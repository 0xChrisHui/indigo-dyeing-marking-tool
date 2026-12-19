import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { backup, drill, drillPrefix, localFile, restore, safePathname, storeConfig } from "../tools/backup/blob-drill.mjs";

const manifest = { resources: { blob: { uploads: { tokenVariable: "TOKEN_X", expectedResourceVariable: "STORE_X" } } } };

function memoryStore(initial = {}) {
  const objects = new Map(Object.entries(initial));
  return {
    objects,
    async put(pathname, body, options) {
      if (objects.has(pathname) && !options.allowOverwrite) throw new Error("exists");
      objects.set(pathname, { bytes: Buffer.from(body), contentType: options.contentType });
    },
    async get(pathname) {
      const found = objects.get(pathname);
      return found ? { statusCode: 200, stream: new Response(found.bytes).body, blob: { contentType: found.contentType } } : null;
    },
    async del(pathname) { objects.delete(pathname); },
    async list() { return { blobs: [...objects.keys()].map((pathname) => ({ pathname })), hasMore: false }; },
  };
}

describe("storeConfig", () => {
  it("needs a token that belongs to the expected store and never echoes either", () => {
    const env = { TOKEN_X: "vercel_blob_rw_abc123_secretvalue", STORE_X: "store_abc123" };
    expect(storeConfig("uploads", env, manifest)).toEqual({ token: env.TOKEN_X, access: "private" });
    let message = "";
    try { storeConfig("uploads", { ...env, STORE_X: "store_other" }, manifest); } catch (error) { message = error.message; }
    expect(message).toMatch(/does not belong/);
    expect(message).not.toContain("abc123");
    expect(() => storeConfig("nope", env, manifest)).toThrow(/Choose one of/);
    expect(() => storeConfig("uploads", {}, manifest)).toThrow(/Configure/);
  });
});

describe("object paths", () => {
  it.each(["a/b.jpg", "customize/1-abc.jpg"])("accepts %s", (path) => expect(safePathname(path)).toBe(true));
  it.each(["", "/abs", "../x", "a/../b", "a//b", "a\\b", "a/./b", "C:\\x", "a\0b"])("rejects %j", (path) => expect(safePathname(path)).toBe(false));
  it("keeps restored files under the backup directory", () => {
    const root = mkdtempSync(join(tmpdir(), "drill-"));
    expect(localFile(root, "a/b.jpg").startsWith(root)).toBe(true);
    expect(() => localFile(root, "../escape")).toThrow(/unsafe/);
  });
});

describe("drill, backup and restore", () => {
  it("proves a synthetic object survives loss and leaves nothing behind", async () => {
    const blob = memoryStore();
    const result = await drill(blob, {});
    expect(result).toMatchObject({ stored: true, readBack: true, lost: true, restoredAfterLoss: true, removed: true });
    expect(blob.objects.size).toBe(0);
  });

  it("backs up every real object, skips drill objects and restores into an empty store without overwriting", async () => {
    const source = memoryStore({
      "customize/1.jpg": { bytes: Buffer.from("one"), contentType: "image/jpeg" },
      "customize/2.jpg": { bytes: Buffer.from("two"), contentType: "image/jpeg" },
      [drillPrefix + "old.bin"]: { bytes: Buffer.from("x"), contentType: "application/octet-stream" },
    });
    const directory = join(mkdtempSync(join(tmpdir(), "drill-")), "backup");
    expect(await backup(source, {}, directory)).toEqual({ objects: 2, bytes: 6 });
    expect(JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")).entries.map((entry) => entry.pathname).sort())
      .toEqual(["customize/1.jpg", "customize/2.jpg"]);
    await expect(backup(source, {}, directory)).rejects.toThrow(/empty/);

    const target = memoryStore({ "customize/2.jpg": { bytes: Buffer.from("newer"), contentType: "image/jpeg" } });
    expect(await restore(target, {}, directory, false)).toMatchObject({ planned: 1, restored: 0, skippedExisting: 1 });
    expect(target.objects.has("customize/1.jpg")).toBe(false);
    expect(await restore(target, {}, directory, true)).toMatchObject({ restored: 1, skippedExisting: 1, hashMismatch: 0 });
    expect(target.objects.get("customize/2.jpg").bytes.toString()).toBe("newer");
    expect(target.objects.get("customize/1.jpg").bytes.toString()).toBe("one");
  });

  it("flags a backup file that no longer matches its recorded hash", async () => {
    const source = memoryStore({ "a.jpg": { bytes: Buffer.from("abc"), contentType: "image/jpeg" } });
    const directory = join(mkdtempSync(join(tmpdir(), "drill-")), "backup");
    await backup(source, {}, directory);
    mkdirSync(join(directory, "objects"), { recursive: true });
    writeFileSync(join(directory, "objects", "a.jpg"), "tampered");
    expect(await restore(memoryStore(), {}, directory, true)).toMatchObject({ hashMismatch: 1, restored: 0 });
  });
});
