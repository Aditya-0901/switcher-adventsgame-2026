import { drawAsset, getImage, type Asset, type PlaceholderShape } from "./assets";

export type Mask = { w: number; h: number; bits: Uint8Array };
export type Pose = { x: number; y: number; w: number; h: number; angle?: number };
const cache = new Map<string, Mask>();

/** Alpha >128, sampled at roughly 1/4 logical resolution. */
export function alphaMask(alpha: ArrayLike<number>, w: number, h: number): Mask {
  return { w, h, bits: Uint8Array.from({ length: w * h }, (_, i) => (alpha[i] ?? 0) > 128 ? 1 : 0) };
}

export function erode(mask: Mask, rx: number, ry = rx): Mask {
  const bits = new Uint8Array(mask.bits.length);
  for (let y = 0; y < mask.h; y++) for (let x = 0; x < mask.w; x++) {
    if (!mask.bits[y * mask.w + x]) continue;
    let inside = true;
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      if ((dx / Math.max(rx, 0.01)) ** 2 + (dy / Math.max(ry, 0.01)) ** 2 > 1) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= mask.w || ny >= mask.h || !mask.bits[ny * mask.w + nx]) inside = false;
    }
    bits[y * mask.w + x] = inside ? 1 : 0;
  }
  return { ...mask, bits };
}

export function getMask(asset: Asset, w: number, h: number, inset = 0, shape: PlaceholderShape = "rect"): Mask {
  const img = getImage(asset);
  const key = `${asset.src}|${w}|${h}|${inset}|${img ? "loaded" : shape}`;
  const found = cache.get(key);
  if (found) return found;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w / 4)); c.height = Math.max(1, Math.ceil(h / 4));
  const ctx = c.getContext("2d");
  if (!ctx) return { w: 1, h: 1, bits: new Uint8Array([1]) };
  drawAsset(ctx, asset, 0, 0, c.width, c.height, shape);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const mask = alphaMask(Array.from({ length: c.width * c.height }, (_, i) => data[i * 4 + 3] ?? 0), c.width, c.height);
  const result = inset ? erode(mask, inset * c.width / w, inset * c.height / h) : mask;
  cache.set(key, result);
  return result;
}

function occupied(mask: Mask, p: Pose, x: number, y: number) {
  const a = -(p.angle ?? 0), dx = x - (p.x + p.w / 2), dy = y - (p.y + p.h / 2);
  const lx = Math.cos(a) * dx - Math.sin(a) * dy + p.w / 2;
  const ly = Math.sin(a) * dx + Math.cos(a) * dy + p.h / 2;
  if (lx < 0 || ly < 0 || lx >= p.w || ly >= p.h) return false;
  return !!mask.bits[Math.floor(ly * mask.h / p.h) * mask.w + Math.floor(lx * mask.w / p.w)];
}

function bounds(p: Pose) {
  const a = p.angle ?? 0;
  const w = Math.abs(Math.cos(a)) * p.w + Math.abs(Math.sin(a)) * p.h;
  const h = Math.abs(Math.sin(a)) * p.w + Math.abs(Math.cos(a)) * p.h;
  return { x: p.x + (p.w - w) / 2, y: p.y + (p.h - h) / 2, w, h };
}

/** Same rotation as the visible sprite; broad phase before 2 px world sampling. */
export function masksOverlap(a: Mask, ap: Pose, b: Mask, bp: Pose): boolean {
  const aa = bounds(ap), bb = bounds(bp);
  const l = Math.max(aa.x, bb.x), r = Math.min(aa.x + aa.w, bb.x + bb.w);
  const t = Math.max(aa.y, bb.y), bot = Math.min(aa.y + aa.h, bb.y + bb.h);
  for (let y = t + 0.5; y < bot; y += 2) for (let x = l + 0.5; x < r; x += 2) {
    if (occupied(a, ap, x, y) && occupied(b, bp, x, y)) return true;
  }
  return false;
}

/** Draw only exposed cell edges, not bounding rectangles. */
export function outlineMask(ctx: CanvasRenderingContext2D, mask: Mask, p: Pose, color: string) {
  ctx.save();
  ctx.translate(p.x + p.w / 2, p.y + p.h / 2); ctx.rotate(p.angle ?? 0); ctx.translate(-p.w / 2, -p.h / 2);
  const cw = p.w / mask.w, ch = p.h / mask.h;
  ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.beginPath();
  for (let y = 0; y < mask.h; y++) for (let x = 0; x < mask.w; x++) {
    if (!mask.bits[y * mask.w + x]) continue;
    const l = x * cw, t = y * ch;
    if (!y || !mask.bits[(y - 1) * mask.w + x]) { ctx.moveTo(l, t); ctx.lineTo(l + cw, t); }
    if (y === mask.h - 1 || !mask.bits[(y + 1) * mask.w + x]) { ctx.moveTo(l, t + ch); ctx.lineTo(l + cw, t + ch); }
    if (!x || !mask.bits[y * mask.w + x - 1]) { ctx.moveTo(l, t); ctx.lineTo(l, t + ch); }
    if (x === mask.w - 1 || !mask.bits[y * mask.w + x + 1]) { ctx.moveTo(l + cw, t); ctx.lineTo(l + cw, t + ch); }
  }
  ctx.stroke(); ctx.restore();
}