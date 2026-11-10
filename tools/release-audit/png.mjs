// Минимальный разбор PNG для release-audit (скриншоты Playwright: 8 бит, RGB или RGBA, без чересстрочности).
import { inflateSync } from 'node:zlib';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** @returns {{ width: number, height: number, at(x: number, y: number): [number, number, number] }} */
export function decodePng(buffer) {
  if (!SIGNATURE.every((byte, i) => buffer[i] === byte)) throw new Error('png: не PNG');
  let offset = 8;
  let header = null;
  const data = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === 'IDAT') data.push(body);
    offset += 12 + length;
  }
  if (!header) throw new Error('png: нет IHDR');
  const channels = header.color === 6 ? 4 : header.color === 2 ? 3 : 0;
  if (header.depth !== 8 || channels === 0 || header.interlace !== 0) throw new Error(`png: формат не поддержан (${JSON.stringify(header)})`);
  const raw = inflateSync(Buffer.concat(data));
  const stride = header.width * channels;
  const pixels = Buffer.alloc(stride * header.height);
  for (let y = 0; y < header.height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = y * (stride + 1) + 1;
    const out = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? pixels[out + i - channels] : 0;
      const up = y > 0 ? pixels[out - stride + i] : 0;
      const upLeft = y > 0 && i >= channels ? pixels[out - stride + i - channels] : 0;
      const predict = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, upLeft);
      pixels[out + i] = (raw[line + i] + predict) & 255;
    }
  }
  return {
    width: header.width,
    height: header.height,
    at(x, y) {
      const cx = Math.max(0, Math.min(header.width - 1, Math.round(x)));
      const cy = Math.max(0, Math.min(header.height - 1, Math.round(y)));
      const i = cy * stride + cx * channels;
      return [pixels[i], pixels[i + 1], pixels[i + 2]];
    },
  };
}
