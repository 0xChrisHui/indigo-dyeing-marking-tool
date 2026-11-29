import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { renderPreview } from "../../../src/features/customize/render-preview.ts";

const fixtures = "e2e/fixtures";
const seed = 20260105;
const output = process.argv[2];
if (!output) throw new Error("Pass an output path for the standalone HTML gallery.");

const names = (await readdir(fixtures)).filter((name) => /^\d{2}-[a-z-]+\.(jpg|png)$/.test(name)).sort();
if (names.length !== 10) throw new Error("The prototype requires all ten locked image fixtures.");

const toThumbnail = (input: Buffer) => sharp(input).autoOrient()
  .resize({ width: 520, height: 520, fit: "inside", withoutEnlargement: true })
  .webp({ quality: 88 }).toBuffer();
const embed = (input: Buffer) => "data:image/webp;base64," + input.toString("base64");

const cards: string[] = [];
for (const name of names) {
  const input = await readFile(join(fixtures, name));
  const original = await toThumbnail(input);
  const rendered = await toThumbnail(await renderPreview(input, seed));
  cards.push(`<section aria-label="${name}">
    <h2>${name}</h2>
    <div class="pair">
      <figure><img alt="合成示例原图" src="${embed(original)}"><figcaption>原图</figcaption></figure>
      <figure><img alt="蓝染效果示意" src="${embed(rendered)}"><figcaption>效果示意</figcaption></figure>
    </div>
  </section>`);
}

await writeFile(output, `<!doctype html>
<html lang="zh-Hans">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>扎染效果原型对照</title>
<style>
body { margin: 0 auto; padding: 1rem; max-width: 72rem; font: 1rem/1.6 system-ui, sans-serif; color: #172638; background: #fbfaf6; }
section { margin-block: 2rem; border-block-start: 1px solid #bac5ce; }
h2 { font-size: 1rem; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
figure { margin: 0; }
img { display: block; width: 100%; height: auto; aspect-ratio: 4/3; object-fit: contain; background: #e4e9ec; }
</style>
<main>
  <h1>扎染效果原型对照</h1>
  <p>十张合成示例使用同一种子 ${seed}。手工扎染每件都有自然差异，成品会与效果示意有所不同。</p>
  ${cards.join("\n")}
</main>
</html>
`);
