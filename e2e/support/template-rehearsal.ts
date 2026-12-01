import { execFile, spawn } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { copyFile, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { shippingRatesSeedInput } from "../../config/shipping-seed";
import { maxTokenSeconds, mintToken } from "../../src/lib/acceptance/token";
import { assertMockApplication } from "./assert-target";
import { labels } from "./labels";

const run = promisify(execFile);
const merchant = "Synthetic Template Workshop";
const product = "Synthetic Indigo Scarf";
const regionLabel = "Synthetic Global";
const sellingPoint = "Made in a synthetic workshop";
const heroCopy = "Synthetic copy for template rehearsal";

export function createRehearsalAuthorization(revision: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
    publicKeyEncoding: { format: "der", type: "spki" },
    privateKeyEncoding: { format: "der", type: "pkcs8" },
  });
  const now = Math.floor(Date.now() / 1000);
  try {
    return {
      verificationKey: publicKey.toString("base64"),
      token: mintToken(privateKey.toString("base64"), {
        modules: "*", sha: revision, iat: now, exp: now + maxTokenSeconds,
      }),
    };
  } finally {
    privateKey.fill(0);
  }
}

async function availablePort() {
  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const address = listener.address();
  await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  if (!address || typeof address === "string") throw new Error("Could not reserve a loopback port.");
  return address.port;
}

async function copySource(root: string, copy: string) {
  const { stdout } = await run("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root, timeout: 10_000 });
  for (const path of new Set(stdout.split("\0").filter(Boolean))) {
    const source = join(root, path);
    const stat = await lstat(source).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (stat?.isFile() && (path === ".env.example" || !/(^|\/)\.env(?:\.|$)/.test(path))) {
      const target = join(copy, path);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(source, target);
    }
  }
  await symlink(join(root, "node_modules"), join(copy, "node_modules"), "dir");
}

async function prepareDatabase(root: string, work: string, env: NodeJS.ProcessEnv, port: number, databaseValue: string, shippingRates: string) {
  const { stdout } = await run("pg_config", ["--bindir"], { timeout: 10_000 });
  const bin = stdout.trim();
  const data = join(work, "pg");
  const passwordFile = join(work, "pg-auth");
  await writeFile(passwordFile, databaseValue + "\n", { mode: 0o600 });
  await run(join(bin, "initdb"), ["-D", data, "-U", "postgres", "--auth-local=trust",
    "--auth-host=scram-sha-256", "--pwfile=" + passwordFile], { env, timeout: 30_000 });
  const stop = async () => {
    await run(join(bin, "pg_ctl"), ["-D", data, "-w", "stop", "-m", "fast"], { env, timeout: 15_000 });
  };
  await run(join(bin, "pg_ctl"), ["-D", data, "-w", "start", "-l", join(work, "postgres.log"),
    "-o", "-h 127.0.0.1 -p " + port + " -k " + work], { env, timeout: 30_000 });
  try {
    const dbEnv = { ...env, PGHOST: work, PGPORT: String(port), PGUSER: "postgres", PGDATABASE: "postgres" };
    const args = ["-X", "--set=ON_ERROR_STOP=1"];
    await run(join(bin, "psql"), [...args, "-f", join(root, ".github/scripts/local-roles.sql")],
      { env: dbEnv, timeout: 15_000 });
    await run(join(bin, "psql"), [...args, "-c", "alter role test_web login"], { env: dbEnv, timeout: 15_000 });
    const change = spawn(join(bin, "psql"), args, { env: dbEnv, stdio: ["pipe", "ignore", "ignore"], timeout: 15_000 });
    const changed = new Promise<void>((resolve, reject) => {
      change.on("error", reject);
      change.on("close", (code) => code === 0 ? resolve() : reject(new Error("Could not initialize the local test role.")));
    });
    change.stdin.end("ALTER ROLE test_web PASSWORD '" + databaseValue + "';\n");
    await changed;
    const { readdir } = await import("node:fs/promises");
    const migrations = (await readdir(join(root, "supabase/migrations"))).filter((name) => name.endsWith(".sql")).sort();
    expect(migrations.length).toBeGreaterThan(0);
    const files = [...migrations.map((name) => join(root, "supabase/migrations", name)), join(root, "supabase/seed.sql"),
      join(root, "config/seed-shipping.sql"), join(root, "config/seed-fixture-cleanup.sql")];
    await run(join(bin, "psql"), [...args, "--single-transaction", "--set=web_role=test_web", "--set=worker_role=test_worker",
      "--set=template_shipping_rates=" + shippingRates,
      "-c", "set role test_migrator; set search_path to business_test, pg_catalog",
      ...files.flatMap((file) => ["-f", file])], { env: dbEnv, timeout: 90_000 });
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}

async function waitForApp(origin: string, deadline: number) {
  while (Date.now() < deadline) {
    try {
      await assertMockApplication(origin, {});
      return;
    } catch {
      await setTimeout(500);
    }
  }
  throw new Error("The copied site's local Mock server did not become healthy.");
}

export async function rehearseTemplate(page: Page, info: TestInfo) {
  const root = process.cwd();
  const work = await mkdtemp(join(tmpdir(), "indigo-rehearsal-"));
  let stopDatabase: (() => Promise<void>) | undefined;
  let stopApp: (() => Promise<void>) | undefined;
  try {
    const copy = join(work, "source");
    await mkdir(copy);
    await copySource(root, copy);
    const { stdout } = await run("git", ["rev-parse", "--absolute-git-dir"], { cwd: root, timeout: 10_000 });
    const env = {
      NODE_ENV: "test" as const,
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      COREPACK_HOME: process.env.COREPACK_HOME,
      PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
      GIT_DIR: stdout.trim(),
      GIT_WORK_TREE: copy,
      TARGET_KIND: "test",
      NEXT_TELEMETRY_DISABLED: "1",
    };
    const guide = await readFile(join(copy, "docs/template-guide.md"), "utf8");
    expect(guide).toContain("config/site.json");
    const file = join(copy, "config/site.json");
    const settings = JSON.parse(await readFile(file, "utf8"));
    expect(settings).toMatchObject({ merchantName: expect.any(String), categories: expect.any(Array), prices: expect.any(Object),
      regions: expect.any(Object), sellingPoints: expect.any(Object), shippingRates: expect.any(Object), copy: expect.any(Object) });
    settings.merchantName = merchant;
    const scarf = settings.categories.find((entry: { id: string }) => entry.id === "scarf");
    expect(scarf).toBeDefined();
    scarf.label = product;
    settings.prices.scarf.standard.usdCents = 3700;
    settings.regions.global.label = regionLabel;
    settings.sellingPoints.global = [sellingPoint];
    settings.shippingRates.US = 1400;
    settings.copy.global.heroDescription = heroCopy;
    await writeFile(file, JSON.stringify(settings, null, 2) + "\n");
    const verified = await run("corepack", ["pnpm", "verify"], { cwd: copy, env, timeout: 240_000, maxBuffer: 4_000_000 });
    await info.attach("template-verify", { body: verified.stdout, contentType: "text/plain" });

    const databasePort = await availablePort();
    const databaseValue = randomUUID();
    stopDatabase = await prepareDatabase(copy, work, env, databasePort, databaseValue, shippingRatesSeedInput(settings.shippingRates));
    const { stdout: revision } = await run("git", ["rev-parse", "--verify", "HEAD"], { cwd: root, env, timeout: 10_000 });
    const authorization = createRehearsalAuthorization(revision.trim());
    const origin = "http://127.0.0.1:" + await availablePort();
    const address = new URL(origin);
    const appEnv = { ...env, NODE_ENV: "production" as const, PORT: address.port,
      DATABASE_URL: `postgresql://test_web:${databaseValue}@${address.hostname}:${databasePort}/postgres`,
      JOBS_SHARED_SECRET: randomUUID(), ACCEPTANCE_VERIFY_KEY: authorization.verificationKey };
    const next = "node_modules/next/dist/bin/next";
    await run(process.execPath, [next, "build", "--webpack"], { cwd: copy, env: appEnv, timeout: 240_000, maxBuffer: 4_000_000 });
    const app = spawn(process.execPath, [next, "start", "--hostname", address.hostname, "--port", address.port],
      { cwd: copy, env: appEnv, stdio: "ignore" });
    const stopped = new Promise<void>((resolve) => {
      app.on("error", () => resolve());
      app.on("close", () => resolve());
    });
    stopApp = async () => {
      if (app.exitCode === null && app.signalCode === null) app.kill("SIGTERM");
      await Promise.race([stopped, setTimeout(5000)]);
      if (app.exitCode === null && app.signalCode === null) app.kill("SIGKILL");
      await stopped;
    };
    await waitForApp(origin, Date.now() + 60_000);
    expect((await page.goto(origin + "/global"))?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(merchant);
    await expect(page.getByText(sellingPoint, { exact: true })).toBeVisible();
    await expect(page.getByText(heroCopy, { exact: true })).toBeVisible();
    await page.getByText(labels["区域切换"].en, { exact: true }).first().click();
    await expect(page.getByRole("option", { name: regionLabel, exact: true })).toBeAttached();
    const shipping = await page.request.get(origin + "/api/shipping/quote?region=us&country=US&category=scarf&quantity=1");
    expect(shipping.status()).toBe(200);
    expect(await shipping.json()).toMatchObject({ currency: "USD", domesticLeg: 149, internationalLeg: 700, total: 849 });
    expect((await page.goto(origin + "/global/products/sample-scarf"))?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(product);
    const tiers = page.getByRole("table", { name: "Price tiers", exact: true });
    await expect(tiers.getByRole("cell", { name: "$37.00", exact: true })).toBeVisible();
    const reportPath = join(work, "report.json");
    const result = await run(process.execPath, ["node_modules/@playwright/test/cli.js", "test",
      "--project", info.project.name, "--grep-invert", "template-final:config-copy", "--reporter=list,json",
      "--output", join(work, "browser-artifacts")], {
      cwd: copy, env: { ...env, BASE_URL: origin, ACCEPTANCE_TOKEN: authorization.token, PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath,
        TMPDIR: work, TMP: work, TEMP: work },
      timeout: 720_000, maxBuffer: 4_000_000,
    });
    const report = JSON.parse(await readFile(reportPath, "utf8"));
    expect(report.config.metadata.adapterMode).toBe("mock");
    expect(report.stats).toMatchObject({ unexpected: 0, skipped: 0 });
    expect(report.stats.expected).toBeGreaterThan(2);
    await info.attach("template-e2e", { body: result.stdout, contentType: "text/plain" });
  } finally {
    try {
      if (stopApp) await stopApp();
    } finally {
      try {
        if (stopDatabase) await stopDatabase();
      } finally {
        await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      }
    }
  }
}
