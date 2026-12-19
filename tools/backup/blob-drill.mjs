#!/usr/bin/env node
// Object-store backup and restore tool for the Vercel Blob stores. Run on the maintainer's computer only.
//   node --env-file=<private env file> tools/backup/blob-drill.mjs drill  --store uploads
//   node --env-file=<private env file> tools/backup/blob-drill.mjs backup --store uploads --out <empty directory>
//   node --env-file=<private env file> tools/backup/blob-drill.mjs restore --store uploads --from <backup directory> [--apply]
// `drill` only touches synthetic objects under backup-drill/ and removes them again. `backup` is read-only.
// `restore` is a dry run unless --apply is given, and it never overwrites an object that already exists.
// The token and store identifiers are read from the environment variables named in env.manifest.json and are never printed.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const drillPrefix = "backup-drill/";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function storeConfig(name, env, manifest) {
  const config = manifest.resources?.blob?.[name];
  if (!config) throw new Error("Choose one of: " + Object.keys(manifest.resources?.blob ?? {}).join(", "));
  const token = env[config.tokenVariable];
  const expected = env[config.expectedResourceVariable];
  if (!token || !expected || !/^store_[a-z0-9]+$/i.test(expected)) throw new Error("Configure the token and expected store for this store.");
  const id = /^vercel_blob_rw_([a-z0-9]+)_/i.exec(token)?.[1];
  if (!id || "store_" + id.toLowerCase() !== expected.toLowerCase()) throw new Error("The token does not belong to the expected store.");
  return { token, access: "private" };
}

// A restored pathname must stay a plain relative object key: no traversal, no absolute or drive paths, no control characters.
export function safePathname(pathname) {
  return typeof pathname === "string" && pathname.length > 0 && pathname.length <= 512 &&
    !pathname.startsWith("/") && !/[\\\0-\x1f]/.test(pathname) &&
    pathname.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

export function localFile(directory, pathname) {
  if (!safePathname(pathname)) throw new Error("Refusing an unsafe object path.");
  const root = resolve(directory);
  const file = resolve(root, "objects", pathname);
  if (!file.startsWith(join(root, "objects") + sep)) throw new Error("Refusing an unsafe object path.");
  return file;
}

async function read(blob, store, pathname) {
  const object = await blob.get(pathname, { ...store, useCache: false, abortSignal: AbortSignal.timeout(30_000) });
  if (object?.statusCode !== 200) return undefined;
  return { bytes: Buffer.from(await new Response(object.stream).arrayBuffer()), contentType: object.blob.contentType };
}

export async function drill(blob, store, now = Date.now()) {
  const pathname = drillPrefix + now + "-" + randomBytes(4).toString("hex") + ".bin";
  const original = randomBytes(64 * 1024);
  const digest = sha256(original);
  const result = { stored: false, readBack: false, restoredAfterLoss: false, removed: false };
  try {
    await blob.put(pathname, original, { ...store, contentType: "application/octet-stream", addRandomSuffix: false, allowOverwrite: false });
    result.stored = true;
    const first = await read(blob, store, pathname);
    result.readBack = first !== undefined && sha256(first.bytes) === digest;
    // The backup copy lives only in memory here; the real tool writes it to a directory.
    const copy = first?.bytes;
    await blob.del(pathname, store);
    result.lost = (await read(blob, store, pathname)) === undefined;
    if (copy && result.lost) {
      await blob.put(pathname, copy, { ...store, contentType: "application/octet-stream", addRandomSuffix: false, allowOverwrite: false });
      const again = await read(blob, store, pathname);
      result.restoredAfterLoss = again !== undefined && sha256(again.bytes) === digest;
    }
  } finally {
    await blob.del(pathname, store).then(() => { result.removed = true; }, () => undefined);
  }
  return result;
}

export async function backup(blob, store, directory) {
  const out = resolve(directory);
  if (existsSync(out) && readdirSync(out).length) throw new Error("Choose an empty backup directory.");
  const entries = [];
  let cursor;
  do {
    const page = await blob.list({ ...store, cursor, limit: 500 });
    for (const item of page.blobs) {
      if (item.pathname.startsWith(drillPrefix)) continue;
      const object = await read(blob, store, item.pathname);
      if (!object) throw new Error("An object listed in the store could not be read.");
      const file = localFile(out, item.pathname);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, object.bytes);
      entries.push({ pathname: item.pathname, size: object.bytes.length, sha256: sha256(object.bytes), contentType: object.contentType });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "manifest.json"), JSON.stringify({ createdAt: new Date().toISOString(), entries }, null, 2) + "\n");
  return { objects: entries.length, bytes: entries.reduce((total, entry) => total + entry.size, 0) };
}

export async function restore(blob, store, directory, apply) {
  const root = resolve(directory);
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  const summary = { planned: 0, restored: 0, skippedExisting: 0, hashMismatch: 0 };
  for (const entry of manifest.entries) {
    const bytes = readFileSync(localFile(root, entry.pathname));
    if (bytes.length !== entry.size || sha256(bytes) !== entry.sha256) { summary.hashMismatch += 1; continue; }
    if (await read(blob, store, entry.pathname)) { summary.skippedExisting += 1; continue; }
    summary.planned += 1;
    if (!apply) continue;
    await blob.put(entry.pathname, bytes, { ...store, contentType: entry.contentType, addRandomSuffix: false, allowOverwrite: false });
    const again = await read(blob, store, entry.pathname);
    if (again && sha256(again.bytes) === entry.sha256) summary.restored += 1; else summary.hashMismatch += 1;
  }
  return summary;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const option = (name) => rest[rest.indexOf("--" + name) + 1];
  const blob = await import("@vercel/blob");
  const manifest = JSON.parse(readFileSync(new URL("../../env.manifest.json", import.meta.url), "utf8"));
  const store = storeConfig(option("store"), process.env, manifest);
  if (command === "drill") {
    const result = await drill(blob, store);
    console.log(JSON.stringify(result));
    if (!(result.stored && result.readBack && result.lost && result.restoredAfterLoss && result.removed)) process.exitCode = 1;
  } else if (command === "backup") {
    console.log(JSON.stringify(await backup(blob, store, option("out") ?? "")));
  } else if (command === "restore") {
    const summary = await restore(blob, store, option("from") ?? "", rest.includes("--apply"));
    console.log(JSON.stringify(summary));
    if (summary.hashMismatch) process.exitCode = 1;
  } else {
    throw new Error("Use drill, backup or restore.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    // Only our own messages are shown; SDK errors can carry request details.
    console.error(error?.message?.startsWith?.("Choose") || error?.message?.startsWith?.("Configure") ||
      error?.message?.startsWith?.("The token") || error?.message?.startsWith?.("Refusing") || error?.message?.startsWith?.("Use ")
      ? error.message : "The object-store tool failed.");
    process.exitCode = 1;
  });
}
