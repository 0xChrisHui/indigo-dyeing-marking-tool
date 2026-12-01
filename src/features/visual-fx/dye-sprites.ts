export type Tint = readonly [number, number, number];
export type DyeSprite = { wet: HTMLCanvasElement; dry: HTMLCanvasElement };

/** Pixel size of one pre-rendered pigment blot. */
export const spriteSize = 128;
/** Sprite radius expressed in stamp radii; the blot edge is irregular, so the sprite keeps spare room. */
export const spriteReach = 1.25;

const unit = spriteSize / 2 / spriteReach;
const variantSeeds = [11, 23, 37, 59];

export const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise on a small lattice; the callers stretch it into fibers. */
function noise(next: () => number, size: number) {
  const cells = Float32Array.from({ length: size * size }, next);
  const wrap = (value: number) => ((value % size) + size) % size;
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smoothstep(0, 1, x - x0);
    const fy = smoothstep(0, 1, y - y0);
    const at = (dx: number, dy: number) => cells[wrap(y0 + dy) * size + wrap(x0 + dx)] ?? 0;
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
    const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

/**
 * Pigment soaking into cloth: a dark core, a wide pale wash, an uneven bleeding edge and fine warp/weft
 * fibers. The dry version keeps less ink inside and gains the faint ring a dried stain leaves behind.
 */
function paintVariant(core: Tint, halo: Tint, seed: number): DyeSprite {
  const next = random(seed);
  const harmonics = [2, 3, 4, 6, 9].map((order, index) => ({
    order,
    amount: [0.06, 0.05, 0.04, 0.025, 0.015][index] ?? 0,
    phase: next() * Math.PI * 2,
  }));
  const warp = noise(next, 24);
  const weft = noise(next, 24);
  const blotch = noise(next, 12);
  const wet = new ImageData(spriteSize, spriteSize);
  const dry = new ImageData(spriteSize, spriteSize);

  for (let y = 0; y < spriteSize; y++) {
    for (let x = 0; x < spriteSize; x++) {
      const dx = x + 0.5 - spriteSize / 2;
      const dy = y + 0.5 - spriteSize / 2;
      const angle = Math.atan2(dy, dx);
      const edge = harmonics.reduce((sum, { order, amount, phase }) => sum + amount * Math.sin(order * angle + phase), 1)
        * (1 + 0.3 * (blotch(x * 0.09, y * 0.09) - 0.5));
      const p = Math.hypot(dx, dy) / unit / edge;
      const grain = 1 + 0.28 * (warp(x * 0.42, y * 0.08) + weft(x * 0.08, y * 0.42) - 1) * 0.5;

      const body = 0.92 * (1 - smoothstep(0, 0.5, p));
      const wash = 0.5 * (1 - smoothstep(0.18, 1, p)) ** 1.6;
      const soaked = Math.min(1, (1 - (1 - body) * (1 - wash)) * (1 - smoothstep(0.9, 1, p)) * grain);
      const ring = 0.55 * Math.exp(-(((p - 0.84) / 0.075) ** 2)) * (1 - smoothstep(0.98, 1.05, p)) * grain;
      const weight = body / (body + wash + 0.001);
      const index = (y * spriteSize + x) * 4;

      for (const [data, alpha] of [[wet, soaked], [dry, Math.min(1, soaked * 0.7 + ring)]] as const) {
        data.data[index] = halo[0] + (core[0] - halo[0]) * weight;
        data.data[index + 1] = halo[1] + (core[1] - halo[1]) * weight;
        data.data[index + 2] = halo[2] + (core[2] - halo[2]) * weight;
        data.data[index + 3] = Math.round(alpha * 255);
      }
    }
  }

  const render = (data: ImageData) => {
    const sprite = document.createElement("canvas");
    sprite.width = spriteSize;
    sprite.height = spriteSize;
    sprite.getContext("2d")?.putImageData(data, 0, 0);
    return sprite;
  };
  return { wet: render(wet), dry: render(dry) };
}

/** Same hue as the theme color, pushed to a brighter, more saturated tone. Channels are 0-255. */
function tone(primary: Tint, saturation: number, lightness: number): Tint {
  const [red, green, blue] = primary.map((channel) => channel / 255) as [number, number, number];
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  const spread = high - low;
  let hue = 0;
  if (spread > 0) {
    if (high === red) hue = ((green - blue) / spread + 6) % 6;
    else if (high === green) hue = (blue - red) / spread + 2;
    else hue = (red - green) / spread + 4;
  }
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (offset: number) => {
    const k = (offset + hue * 2) % 12;
    return Math.round((lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return [channel(0), channel(8), channel(4)];
}

/**
 * Builds the blot variants from the theme color. The theme color is near black, so the dye is drawn as a
 * livelier indigo of the same hue: a deep saturated core inside a lighter, clearer wash.
 */
export function makeDyeSprites(primary: Tint): DyeSprite[] {
  const saturation = Math.max(0.9, rgbSaturation(primary));
  const core = tone(primary, saturation, 0.38);
  const halo = tone(primary, saturation, 0.54);
  return variantSeeds.map((seed) => paintVariant(core, halo, seed));
}

function rgbSaturation(color: Tint) {
  const [high, low] = [Math.max(...color), Math.min(...color)].map((value) => value / 255) as [number, number];
  return high === low ? 0 : (high - low) / (1 - Math.abs(high + low - 1));
}
