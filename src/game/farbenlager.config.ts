import { ASSETS, type Asset } from "@/game/assets";
import { TIERS } from "@/game/games";

/** Farben: neue Farben nur hier ergänzen. Beschriftungen sind in den Kistengrafiken enthalten. */
export type ColorDef = { id: string; name: string; hex: string; text: string; fromT?: number };
/** Produkte: neue Produkte nur hier ergänzen (Asset + Farb-ID). */
export type ProductDef = { asset: Asset; color: string };

const PF = ASSETS.produkteFarbenlager;

/** Ab dieser Spielzeit (s) kommen die ähnlichen Farben (Blanc, Marine) dazu. */
export const LATE_COLOR_T = 30;

export const FL_COLORS: ColorDef[] = [
  { id: "lavender", name: "Lavender", hex: "#c8bde6", text: "#1d1d1b" },
  { id: "gris_chine", name: "Gris Chiné", hex: "#c4c6c6", text: "#1d1d1b" },
  { id: "petrol", name: "Petrol", hex: "#2f5f74", text: "#ffffff" },
  { id: "blanc", name: "Blanc", hex: "#f7f7f4", text: "#1d1d1b", fromT: LATE_COLOR_T },
  { id: "marine", name: "Marine", hex: "#1f2a55", text: "#ffffff", fromT: LATE_COLOR_T },
];

/** Farben, die zur Zeit t im Spiel sind. */
export const activeColors = (t: number) => FL_COLORS.filter((c) => (c.fromT ?? 0) <= t);

export const FL_PRODUCTS: ProductDef[] = Object.entries(PF).flatMap(([color, list]) => list.map((asset) => ({ asset, color })));

export type Pos = "left" | "right" | "down";
export const POSES: Pos[] = ["left", "right", "down"];
export type Assign = Record<Pos, string>;

export const BOX: Record<Pos, { x: number; y: number; w: number; h: number }> = {
  left: { x: 0, y: 505, w: 120, h: 105 },
  right: { x: 270, y: 505, w: 120, h: 105 },
  down: { x: 111, y: 654, w: 168, h: 147 },
};
export type BoxRects = Record<Pos, { x: number; y: number; w: number; h: number }>;
/** Kisten-Lage folgt dem Layout (unten verankert); ohne Angabe die 844er-Referenz. */
export const boxOpening = (pos: Pos, box: BoxRects = BOX) => {
  const b = box[pos];
  return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.15 };
};
export const TRAP_HINT_SECONDS = 1.5;
export const falseLabelPositions = (a: Assign, labels: Assign) => POSES.filter((p) => a[p] !== labels[p]);
export const isLabelTrapMistake = (a: Assign, labels: Assign, pos: Pos, productColor: string) =>
  a[pos] !== productColor && labels[pos] === productColor;

export const colorById = (id: string) => FL_COLORS.find((c) => c.id === id)!;

const shuffle = <T,>(a: T[], rnd = Math.random) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
};

/** Neu mischen: 3 der Farben, zufällige Positionen, nie identisch mit vorher. */
export function shuffleAssign(prev: Assign | null, rnd = Math.random, t = 0): Assign {
  for (;;) {
    const c = shuffle(activeColors(t).map((x) => x.id), rnd).slice(0, 3);
    const next = { left: c[0]!, right: c[1]!, down: c[2]! };
    if (!prev || POSES.some((p) => prev[p] !== next[p])) return next;
  }
}

export const hasBox = (a: Assign, color: string) => POSES.some((p) => a[p] === color);

/** Same actual product pool in gameplay and simulation, including late colour unlock. */
export function productPool(a: Assign, t: number, pass: boolean) {
  const colors = activeColors(t).map((c) => c.id);
  const available = FL_PRODUCTS.filter((p) => colors.includes(p.color));
  const pool = available.filter((p) => hasBox(a, p.color) !== pass);
  return pool.length ? pool : available;
}

/** Serien-Multiplikator: ×2 ab 5, ×3 ab 10, ×4 ab 20. */
export const multiplier = (streak: number) => (streak >= 20 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1);

export const POINTS_CORRECT = 10;
export const POINTS_PASS = 5;

/**
 * Bandtempo: alle 10 s +15 % (wie bisher), neu mit Obergrenze. Ohne Grenze wurde das Band nach ≈ 3 min unspielbar
 * (681 px/s, 4 min: 1574 px/s). Abnahme 15.11.: Höchsttempo ≈ 300 px/s, einstellbar; Schwellen-Erreichbarkeit per Simulation geprüft.
 */
export const BELT = { start: 55, factor: 1.15, everySeconds: 10, maxSpeed: 300 } as const;
export const bandSpeed = (t: number, maxSpeed: number = BELT.maxSpeed) =>
  Math.min(maxSpeed, BELT.start * Math.pow(BELT.factor, Math.floor(t / BELT.everySeconds)));

/** Abstand zwischen Produkten (px), wird mit der Zeit kleiner. */
export const spawnGap = (t: number, rnd = Math.random) => {
  const k = Math.min(1, t / 60);
  return 90 - 65 * k + rnd() * (40 - 20 * k);
};

/** Anteil «Durchläufer»: 15 % → 30 % über 90 s. */
export const passShare = (t: number) => 0.15 + 0.15 * Math.min(1, t / 90);

/** Produkte bis zum nächsten Farbwechsel. */
export function nextChangeIn(changes: number, t: number, rnd = Math.random) {
  if (changes === 0) return 8;
  const late = changes >= 4 || t >= 45;
  const [a, b] = late ? [3, 5] : [4, 7];
  return a + Math.floor(rnd() * (b - a + 1));
}

/** Warndauer vor dem Wechsel (s); ab 60 s keine Warnung. */
export const warnDuration = (t: number) => (t < 20 ? 1 : t < 40 ? 0.6 : t < 60 ? 0.3 : 0);

/** Falle «Falsche Schrift» nur zwischen 20-%- und 30-%-Schwelle. */
export function trapActive(score: number) {
  const tiers = TIERS.farbenlager;
  const t20 = tiers.find((x) => x.pct === 20)!.at;
  const t30 = tiers.find((x) => x.pct === 30)!.at;
  return score >= t20 && score < t30;
}
export const TRAP_CHANCE = 0.4;

/** Beschriftungen je Kiste; bei aktiver Falle trägt eine Kiste den Namen einer anderen Farbe. */
export function makeLabels(a: Assign, score: number, rnd = Math.random, t = 0): Assign {
  const labels = { ...a };
  if (trapActive(score) && rnd() < TRAP_CHANCE) {
    const pos = POSES[Math.floor(rnd() * 3)]!;
    const others = activeColors(t).filter((c) => c.id !== a[pos]);
    labels[pos] = others[Math.floor(rnd() * others.length)]!.id;
  }
  return labels;
}

/** Trefferfläche beim Wischstart: Produktgrösse plus Rand (px). */
export const GRAB_MARGIN = 16;
type BandItem = { y: number; h: number };
/** Unterstes Produkt auf dem Band (grösstes y). */
export const lowestProduct = <T extends BandItem>(items: T[]): T | null =>
  items.reduce<T | null>((a, b) => (!a || b.y > a.y ? b : a), null);
/** Produkt unter dem Finger (x/y logisch); sonst das unterste. Bei Überschneidung gewinnt die nächste Mitte. */
export function pickProduct<T extends BandItem>(items: T[], px: number, py: number, itemX: number, itemW: number): T | null {
  const m = GRAB_MARGIN;
  const hits = items.filter((i) => px >= itemX - m && px <= itemX + itemW + m && py >= i.y - m && py <= i.y + i.h + m);
  if (!hits.length) return lowestProduct(items);
  return hits.reduce((a, b) => (Math.abs(b.y + b.h / 2 - py) < Math.abs(a.y + a.h / 2 - py) ? b : a));
}
/** Tastatur «Pfeil hoch»: Auswahl springt auf das nächste Produkt über der aktuellen (oder über dem untersten). */
export function nextAbove<T extends BandItem>(items: T[], current: T | null): T | null {
  const cur = current && items.includes(current) ? current : lowestProduct(items);
  if (!cur) return null;
  const above = items.filter((i) => i.y < cur.y);
  return lowestProduct(above) ?? cur;
}

/** Mindestlänge eines Wischs (px), darunter gilt es als Tippen. */
export const SWIPE_MIN = 25;
/** Knappe Fälle: Winkeldifferenz Mitte/Seite unter diesem Wert (Grad) → Seite, wenn dx deutlich ist. */
export const SIDE_TIE_DEG = 10;
/** dx gilt als deutlich ab diesem Anteil der Wischlänge (≈ 17° Abweichung von der Senkrechten). */
export const SIDE_DX_SHARE = 0.3;

export const boxCenter = (pos: Pos, box: BoxRects = BOX) => {
  const b = box[pos];
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};
const angleBetween = (ax: number, ay: number, bx: number, by: number) => {
  const d = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
};

/**
 * Zielkiste eines Wischs: Richtung vom Produkt (Startpunkt) zur Mitte jeder Kiste,
 * gewählt wird der kleinste Winkel zum Wischvektor. Knapp zwischen Mitte und Seite → Seite, wenn dx deutlich.
 * Wisch überwiegend nach oben (oder zu kurz) → null, wie bisher keine Aktion.
 */
export function swipeTarget(origin: { x: number; y: number }, dx: number, dy: number, box: BoxRects = BOX): Pos | null {
  const len = Math.hypot(dx, dy);
  if (len < SWIPE_MIN) return null;
  if (dy < 0 && -dy >= Math.abs(dx)) return null;
  const ang = POSES.map((p) => {
    const c = boxCenter(p, box);
    return { p, a: angleBetween(dx, dy, c.x - origin.x, c.y - origin.y) };
  }).sort((a, b) => a.a - b.a);
  const best = ang[0]!;
  if (best.p === "down" && Math.abs(dx) >= SIDE_DX_SHARE * len) {
    const side = ang.find((x) => x.p === (dx < 0 ? "left" : "right"))!;
    if (side.a - best.a < SIDE_TIE_DEG) return side.p;
  }
  return best.p;
}
