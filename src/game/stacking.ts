import { PERFECT_WINDOW, POINTS_OK, POINTS_PERFECT } from "@/game/geschenkturm.config";

export const PACKAGE_WIDTH = 90;
export const PACKAGE_HEIGHT = PACKAGE_WIDTH * 96 / 112;
export const PACKAGE_STEP = PACKAGE_HEIGHT * (0.84 - 0.28);
export const PACKAGE_SUPPORT = PACKAGE_WIDTH * 0.8;
export type StackBlock = { cx: number; w: number };
export type Support = { l: number; r: number; y: number };

export function landing(cx: number, support: Pick<Support, "l" | "r">) {
  const supported = cx >= support.l && cx <= support.r;
  const perfect = Math.abs(cx - (support.l + support.r) / 2) < PERFECT_WINDOW;
  return { supported, perfect, points: supported ? perfect ? POINTS_PERFECT : POINTS_OK : 0 };
}

/** Equal-sized packages have equal mass. Check the COM above EVERY supporting plane. */
/** Max. Neigung durch Wellen/Wackeln: Schwerpunkt eines geraden 12er-Turms wandert höchstens 50 % der halben Auflage aus. */
export const MAX_ENV_TILT = Math.atan((0.5 * PACKAGE_SUPPORT / 2) / (PACKAGE_STEP * 5.5));
/** Umwelt-Neigung begrenzen; nur echter Versatz (raw risk > 0.55) erlaubt mehr. */
export function clampTilt(angle: number, rawRisk: number) {
  const max = MAX_ENV_TILT + Math.max(0, rawRisk - 0.55) * 0.14;
  return Math.max(-max, Math.min(max, angle));
}

export function stability(blocks: StackBlock[], base: Support, angle: number) {
  let risk = 0, level = -1, direction = 1;
  for (let i = 0; i < blocks.length; i++) {
    const below = blocks[i - 1];
    const l = below ? below.cx - PACKAGE_SUPPORT / 2 : base.l;
    const r = below ? below.cx + PACKAGE_SUPPORT / 2 : base.r;
    let sum = 0;
    for (let j = i; j < blocks.length; j++) {
      // Vertical lever arm relative to this supporting plane; positive rotation leans right.
      sum += (blocks[j]?.cx ?? 0) + Math.tan(angle) * PACKAGE_STEP * (j - i + 0.5);
    }
    const center = sum / (blocks.length - i);
    const localRisk = Math.abs(center - (l + r) / 2) / ((r - l) / 2);
    if (localRisk > risk) { risk = localRisk; direction = center < (l + r) / 2 ? -1 : 1; }
    if (level < 0 && (center < l || center > r)) { level = i; direction = center < l ? -1 : 1; }
  }
  return { risk, level, direction };
}

/** Whole tail fin (both lobes incl. notch): left outer edge up to just before the outline jumps up to the hat.
 *  y = highest fin point; tops = silhouette top per logical x (300x183 coords). */
export function tailSupport(alpha: ArrayLike<number>, width: number, height: number): (Support & { tops: (number | null)[] }) | null {
  const sx = width / 300, sy = height / 183;
  const top = (x: number) => {
    const px = Math.min(width - 1, Math.floor(x * sx));
    for (let y = 0; y < Math.min(height, 90 * sy); y++) if ((alpha[y * width + px] ?? 0) > 128) return y / sy;
    return null;
  };
  const tops = Array.from({ length: 300 }, (_, x) => top(x));
  let l = -1;
  for (let x = 0; x <= 60 && l < 0; x++) if (tops[x] !== null) l = x;
  if (l < 0) return null;
  let r = -1;
  for (let x = l + 1; x < 300; x++) {
    const t = tops[x], prev = tops[x - 1];
    if (t == null || prev == null || t < prev - 12) { r = x - 3; break; }
  }
  if (r <= l + 10) return null;
  let y = Infinity;
  for (let x = l; x <= r; x++) { const t = tops[x]; if (t != null) y = Math.min(y, t); }
  return { l, r, y, tops };
}

/** Highest silhouette point under a package base [from, to] (logical x). */
export function finTopUnder(tops: (number | null)[], from: number, to: number) {
  let y = Infinity;
  for (let x = Math.max(0, Math.floor(from)); x <= Math.min(tops.length - 1, Math.ceil(to)); x++) {
    const t = tops[x]; if (t != null) y = Math.min(y, t);
  }
  return y;
}
