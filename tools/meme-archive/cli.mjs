import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";

const archive = "local/meme-archive";
const runName = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;
const recordName = /^[a-f0-9-]{36}\.json$/;
const extensions = { jpeg: "jpg", png: "png", webp: "webp", gif: "gif" };
const fields = [
  ["keywords", "Search keywords"], ["prompt", "Prompt"], ["reason", "Selection reason"],
  ["result", "Selection result"], ["region", "Region"],
];

async function privateDirectory(path) {
  await mkdir(path, { mode: 0o700 }).catch((error) => {
    if (error.code !== "EEXIST") throw error;
  });
  if (!(await lstat(path)).isDirectory()) throw new Error("Archive directories must be local directories.");
}

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim();
}

async function archiveDirectory(root, run) {
  const relative = join(archive, run);
  if (git(["ls-files", "--", "local", archive, relative], root) ||
      git(["check-ignore", "--", relative], root) !== relative) {
    throw new Error("Keep the archive in the Git-ignored local directory.");
  }
  for (const path of ["local", archive, relative]) await privateDirectory(join(root, path));
  return join(root, relative);
}

const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

async function addRecord(directory, values) {
  const original = await readFile(values.image);
  const metadata = await sharp(original).metadata().catch(() => {
    throw new Error("Choose a readable JPEG, PNG, WebP or GIF image.");
  });
  const extension = Object.hasOwn(extensions, metadata.format) ? extensions[metadata.format] : undefined;
  if (!extension) throw new Error("Choose a JPEG, PNG, WebP or GIF image.");
  const id = randomUUID();
  const image = id + "." + extension;
  await writeFile(join(directory, image), original, { flag: "wx", mode: 0o600 });
  const record = { title: values.title.trim(), image, date: new Date().toISOString() };
  for (const [key] of fields) if (values[key]) record[key] = values[key];
  const temporary = join(directory, id + ".json.tmp");
  await writeFile(temporary, JSON.stringify(record, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  await rename(temporary, join(directory, id + ".json"));
}

async function buildArchive(directory) {
  const records = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !recordName.test(entry.name)) continue;
    const record = JSON.parse(await readFile(join(directory, entry.name), "utf8"));
    const stem = entry.name.slice(0, -5);
    if (typeof record?.title !== "string" || typeof record.date !== "string" ||
        !Object.values(extensions).some((extension) => record.image === stem + "." + extension) ||
        !(await lstat(join(directory, record.image))).isFile()) {
      throw new Error("Check the archive record and its local image.");
    }
    records.push(record);
  }
  records.sort((left, right) => left.date.localeCompare(right.date) || left.image.localeCompare(right.image));
  const cards = records.map((record) => {
    const details = [["date", "Date"], ...fields].flatMap(([key, label]) =>
      typeof record[key] === "string" ? [`<dt>${label}</dt><dd>${escapeHtml(record[key])}</dd>`] : []);
    const title = escapeHtml(record.title);
    return `<article><h2>${title}</h2><img src="${record.image}" alt="${title}"><dl>${details.join("")}</dl></article>`;
  });
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>Private meme archive</title>
<style>
body { color: #1c2430; background: #f7f7f5; font: 1rem/1.55 system-ui, sans-serif; margin: 1rem; overflow-wrap: anywhere; }
main { max-width: 72rem; margin-inline: auto; }
section { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 1rem; }
article { background: white; padding: 1rem; }
img { display: block; width: 100%; height: auto; }
dt { font-weight: bold; }
dd { margin: 0 0 .5rem; }
</style>
<main><h1>Private meme archive</h1><section>${cards.join("\n")}</section></main></html>
`;
  const temporary = join(directory, randomUUID() + ".html.tmp");
  await writeFile(temporary, html, { flag: "wx", mode: 0o600 });
  await rename(temporary, join(directory, "index.html"));
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      run: { type: "string" },
      title: { type: "string" },
      image: { type: "string" },
      ...Object.fromEntries(fields.map(([key]) => [key, { type: "string" }])),
    },
  });
  const [command] = positionals;
  if (positionals.length !== 1 || !values.run || !runName.test(values.run) ||
      (command === "add" ? !values.title?.trim() || !values.image
        : command !== "build" || Object.keys(values).length !== 1)) {
    throw new Error("Use add --run RUN --title TITLE --image IMAGE, or build --run RUN.");
  }
  const root = git(["rev-parse", "--show-toplevel"], process.cwd());
  const directory = await archiveDirectory(root, values.run);
  if (command === "add") await addRecord(directory, values);
  else await buildArchive(directory);
} catch (error) {
  const message = error instanceof Error && !("code" in error) ? error.message : "Check the local archive and source image.";
  process.stderr.write(message + "\n");
  process.exitCode = 1;
}
