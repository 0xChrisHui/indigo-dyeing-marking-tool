// Byte-mode QR, version 4-L. The only payload is the testnet receiving address.
const size = 33;
const dataLength = 80;
const parityLength = 20;

function multiply(left: number, right: number) {
  let product = 0;
  for (let bit = 0; bit < 8; bit++) {
    if ((right >>> bit) & 1) product ^= left;
    left = (left << 1) ^ (left & 0x80 ? 0x11d : 0);
  }
  return product;
}

function codewords(value: string) {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > dataLength - 2) throw new Error("Receiving address exceeds QR capacity.");
  const values = [0x40 | (bytes.length >>> 4)];
  let previous = bytes.length;
  for (const byte of bytes) {
    values.push(((previous & 15) << 4) | (byte >>> 4));
    previous = byte;
  }
  values.push((previous & 15) << 4);
  for (let index = 0; values.length < dataLength; index++) values.push(index % 2 === 0 ? 0xec : 0x11);
  const generator = [1];
  let power = 1;
  for (let index = 0; index < parityLength; index++) {
    generator.push(0);
    for (let term = generator.length - 1; term > 0; term--) {
      generator[term] = (generator[term] ?? 0) ^ multiply(generator[term - 1] ?? 0, power);
    }
    power = multiply(power, 2);
  }
  const remainder = [...values, ...Array<number>(parityLength).fill(0)];
  for (let index = 0; index < dataLength; index++) {
    const factor = remainder[index] ?? 0;
    for (let term = 1; term <= parityLength; term++) {
      remainder[index + term] = (remainder[index + term] ?? 0) ^ multiply(generator[term] ?? 0, factor);
    }
  }
  return values.concat(remainder.slice(dataLength));
}

export function qrPath(address: string) {
  const pixels = new Int8Array(size * size).fill(-1);
  const paint = (x: number, y: number, dark: boolean) => { pixels[y * size + x] = Number(dark); };
  for (let index = 0; index < size; index++) {
    paint(index, 6, index % 2 === 0);
    paint(6, index, index % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      const column = x + dx;
      const row = y + dy;
      if (column >= 0 && column < size && row >= 0 && row < size) paint(column, row, distance !== 2 && distance !== 4);
    }
  }
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    paint(26 + dx, 26 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // Level L, mask zero. Coordinates include both copies of the format information.
  const format = 0x77c4;
  for (let index = 0; index < 15; index++) {
    const dark = ((format >>> index) & 1) === 1;
    if (index < 6) paint(8, index, dark);
    else if (index < 8) paint(8, index + 1, dark);
    else if (index === 8) paint(7, 8, dark);
    else paint(14 - index, 8, dark);
    if (index < 8) paint(size - 1 - index, 8, dark);
    else paint(8, size - 15 + index, dark);
  }
  paint(8, size - 8, true);
  const words = codewords(address);
  let bit = 0;
  let upward = true;
  for (let column = size - 1; column > 0; column -= 2) {
    if (column === 6) column = 5;
    for (let index = 0; index < size; index++) {
      const y = upward ? size - 1 - index : index;
      for (const x of [column, column - 1]) {
        if (pixels[y * size + x] !== -1) continue;
        const value = ((words[bit >>> 3] ?? 0) >>> (7 - (bit & 7))) & 1;
        paint(x, y, Boolean(value ^ Number((x + y) % 2 === 0)));
        bit++;
      }
    }
    upward = !upward;
  }
  return Array.from(pixels, (dark, index) => dark ? `M${index % size} ${Math.floor(index / size)}h1v1h-1z` : "").join("");
}
