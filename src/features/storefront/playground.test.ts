import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { regionKey } from "@/lib/contracts";
import { homeGallery, playgroundItems, regionGallery } from "./gallery";
import { checkFile, createPreview, PlaygroundError, pollTiming, waitForPreview } from "./playground-api";
import { assetRegionFor, galleryCodes, gallerySplit, playgroundEntries, uploadAvailable, uploadLimit } from "./playground-data";

const languages = ["zh", "zh-Hant", "en", "es", "ar"] as const;
const messages = (language: string) =>
  JSON.parse(readFileSync(`src/features/storefront/messages/${language}.json`, "utf8")) as {
    galleryMotifs: Record<string, string>; playground: Record<string, unknown>;
  };

function leaves(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix ? `${prefix}.${key}` : key));
}

describe("gallery split", () => {
  it("gives every region five home pieces and the other five to the Playground, with none repeated", () => {
    for (const [region, split] of Object.entries(gallerySplit)) {
      expect(split.home, region).toHaveLength(5);
      expect(split.playground, region).toHaveLength(5);
      expect([...split.home, ...split.playground].sort(), region).toEqual([...galleryCodes]);
    }
  });

  it("keeps the curled dragon cn-03 on the Chinese home gallery", () => {
    expect(gallerySplit.cn.home).toContain("03");
    expect(homeGallery("cn").map((item) => item.id)).toContain("cn-03");
  });

  it("resolves every region: five home scenes, five Playground entries, /products still ten", () => {
    for (const region of regionKey.options) {
      expect(homeGallery(region)).toHaveLength(5);
      expect(playgroundItems(region)).toHaveLength(5);
      expect(regionGallery(region)).toHaveLength(10);
    }
    expect(playgroundItems("global")).toEqual(playgroundItems("us"));
    expect(assetRegionFor("global")).toBe("us");
  });

  it("builds each Playground entry from a scene code of the region, except cn, where Naiwa replaces cn-04", () => {
    for (const [region, entries] of Object.entries(playgroundEntries)) {
      const split = gallerySplit[region as keyof typeof gallerySplit].playground.map((code) => `${region}-${code}`);
      const expected = region === "cn" ? ["cn-naiwa", ...split.filter((id) => id !== "cn-04")] : split;
      expect(entries.map((entry) => entry.id), region).toEqual(expected);
    }
    expect(playgroundItems("cn")[0]?.naiwa).toBe(true);
    expect(playgroundItems("cn")[0]?.design).toBe("g6-002");
  });

  it("ships both images for every entry and a credit line with a license (or an honest unknown)", () => {
    for (const region of regionKey.options) {
      for (const item of playgroundItems(region)) {
        expect(existsSync(`public${item.sourceSrc}`), item.sourceSrc).toBe(true);
        expect(existsSync(`public${item.indigoSrc}`), item.indigoSrc).toBe(true);
        expect(item.credit.trim(), item.id).not.toBe("");
        expect(item.license.trim(), item.id).not.toBe("");
        if (item.url) expect(item.url, item.id).toMatch(/^https:\/\//);
        expect(JSON.stringify(item), item.id).not.toMatch(/\b[A-Za-z]:\\\\|local\/meme-scout/);
      }
    }
    // The scene photos behind the home gallery and /products still exist.
    for (const region of regionKey.options) {
      for (const item of regionGallery(region)) expect(existsSync(`public${item.src}`), item.src).toBe(true);
    }
  });

  it("opens uploads everywhere except /cn, where the preview API refuses them", () => {
    expect(regionKey.options.filter((region) => !uploadAvailable(region)).sort()).toEqual(["cn"]);
  });
});

describe("Playground messages", () => {
  it("has the same keys in all five languages and a motif name for every gallery piece", () => {
    const expected = leaves(messages("en").playground).sort();
    for (const language of languages) {
      const data = messages(language);
      expect(leaves(data.playground).sort(), language).toEqual(expected);
      for (const region of ["cn", "us", "eu", "latam", "me"]) {
        for (const code of galleryCodes) expect(data.galleryMotifs[`${region}-${code}`], `${language} ${region}-${code}`).toBeTruthy();
      }
      expect(data.galleryMotifs["cn-naiwa"], language).toBeTruthy();
    }
  });

  it("names the dragon cn-03 and the Naiwa frog entry in every language", () => {
    expect(messages("zh").galleryMotifs["cn-03"]).toBe("盘龙");
    expect(messages("zh").galleryMotifs["cn-naiwa"]).toBe("奶蛙");
    expect(messages("zh-Hant").galleryMotifs["cn-naiwa"]).toBe("奶蛙");
    for (const language of ["en", "es", "ar"]) expect(messages(language).galleryMotifs["cn-naiwa"]).toMatch(/naiwa|نايوا/i);
    for (const language of ["en", "es", "ar"]) expect(messages(language).galleryMotifs["cn-03"]).not.toMatch(/naiwa|نايوا/i);
  });
});

describe("Playground client", () => {
  afterEach(() => vi.unstubAllGlobals());
  const file = (name: string, type: string, size: number) => new File([new Uint8Array(size)], name, { type });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const id = "5b1f0c1e-6d3a-4f35-9a52-0a4d9c2f7e11";
  const route = `/api/customize/previews/${id}`;

  it("checks type and size before any network call", () => {
    expect(checkFile(file("a.png", "image/png", 10))).toBeNull();
    expect(checkFile(file("a.heic", "", 10))).toBeNull();
    expect(checkFile(file("a.gif", "image/gif", 10))).toBe("format");
    expect(checkFile(file("a.png", "image/png", 0))).toBe("size");
    expect(checkFile(file("a.png", "image/png", uploadLimit + 1))).toBe("size");
  });

  it("polls until the preview leaves pending, backing off but never beyond the cap", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls += 1;
      return reply({ preview: calls < 4 ? { id, state: "pending", attempts: 0 } : { id, state: "ready", attempts: 1, imageRoute: route } });
    }));
    const delays: number[] = [];
    let clock = 0;
    let slow = 0;
    const result = await waitForPreview("us", id, {
      sleep: async (ms) => { delays.push(ms); clock += ms; },
      now: () => clock,
      onSlow: () => { slow += 1; },
    });
    expect(result).toEqual({ id, state: "ready", attempts: 1, imageRoute: route });
    expect(delays[0]).toBe(pollTiming.firstMs);
    expect(delays.every((delay, index) => index === 0 || delay >= (delays[index - 1] ?? 0))).toBe(true);
    expect(Math.max(...delays)).toBeLessThanOrEqual(pollTiming.maxMs);
    expect(slow).toBe(0);
  });

  it("tells the UI once that it is slow, then gives up with a timeout code at the hard limit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ preview: { id, state: "pending", attempts: 0 } })));
    let clock = 0;
    let slow = 0;
    await expect(waitForPreview("us", id, {
      sleep: async (ms) => { clock += ms; },
      now: () => clock,
      onSlow: () => { slow += 1; },
    })).rejects.toMatchObject({ code: "timeout" });
    expect(slow).toBe(1);
    expect(clock).toBeGreaterThanOrEqual(pollTiming.giveUpAfterMs);
  });

  it("tolerates a couple of dropped polls but not a run of them", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls += 1;
      if (calls <= 2) throw new TypeError("offline");
      return reply({ preview: { id, state: "failed", attempts: 2 } });
    }));
    await expect(waitForPreview("us", id, { sleep: async () => {} })).resolves.toMatchObject({ state: "failed" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await expect(waitForPreview("us", id, { sleep: async () => {} })).rejects.toBeInstanceOf(PlaygroundError);
  });

  it("maps the daily limit and refuses image routes outside the private preview path", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ code: "daily_limit" }, 429)));
    await expect(createPreview("us", id)).rejects.toMatchObject({ code: "dailyLimit" });
    vi.stubGlobal("fetch", vi.fn(async () => reply({ preview: { id, state: "ready", attempts: 1, imageRoute: "https://example.invalid/x.png" } })));
    await expect(createPreview("us", id)).rejects.toMatchObject({ code: "previewError" });
    vi.stubGlobal("fetch", vi.fn(async () => reply({ preview: { id, state: "ready", attempts: 1, imageRoute: route } })));
    await expect(createPreview("us", id)).resolves.toMatchObject({ imageRoute: route });
  });
});
