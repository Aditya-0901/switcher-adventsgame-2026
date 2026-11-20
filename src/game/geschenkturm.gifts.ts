/**
 * Geschenkturm – Geschenk-Designs (Hafen-Geschenkwerkstatt, freigegeben 16.11.2026).
 * Mischung: sechs Geschenkpapiere (im Code gezeichnet) und das bisherige Paket-Bild (paket.png, unverändert).
 * Jedes Geschenk füllt exakt den sichtbaren Körper des bisherigen Pakets (72 × 43 px bei 90 px Breite),
 * damit Bild und Kollision deckungsgleich bleiben. Nur Darstellung – keine Spielregeln.
 */
import { ASSETS, getImage } from "@/game/assets";
import { PK_W, VB, VT, hOf } from "@/game/geschenkturm.core";

export const GIFT_COLORS = {
  petrol: "#1f6a73",
  ocean: "#2c5b8f",
  rouge: "#a8323e",
  yellow: "#f4e21f",
  green: "#577b67",
  kraft: "#c99a62",
  gold: "#f2c14e",
  red: "#c8233a",
  white: "#ffffff",
} as const;

export type GiftPattern = "dots" | "stars" | "stripes" | "flakes" | "twine" | "checks";
export type GiftDesign =
  | { kind: "paper"; paper: string; pattern: GiftPattern; ink: string; ribbon: string }
  | { kind: "paket" };

const C = GIFT_COLORS;
/** Reihenfolge der Designs; das Original-Paket ist eines davon. */
export const GIFT_DESIGNS: GiftDesign[] = [
  { kind: "paper", paper: C.rouge, pattern: "dots", ink: "#f6d2d6", ribbon: C.gold },
  { kind: "paper", paper: C.petrol, pattern: "stars", ink: C.gold, ribbon: C.white },
  { kind: "paket" },
  { kind: "paper", paper: C.yellow, pattern: "stripes", ink: "#f8f0a0", ribbon: C.red },
  { kind: "paper", paper: C.ocean, pattern: "flakes", ink: "#cfe3ff", ribbon: C.gold },
  { kind: "paper", paper: C.kraft, pattern: "twine", ink: "#a8743e", ribbon: C.red },
  { kind: "paper", paper: C.green, pattern: "checks", ink: "#7fa08d", ribbon: C.gold },
];

/** Design für das n-te Geschenk einer Lieferung (stabil, solange der Turm wächst). */
export const giftDesign = (n: number, delivery = 1): GiftDesign =>
  GIFT_DESIGNS[
    (((n + delivery * 3) % GIFT_DESIGNS.length) + GIFT_DESIGNS.length) % GIFT_DESIGNS.length
  ]!;

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) {
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function pattern(
  ctx: CanvasRenderingContext2D,
  d: Extract<GiftDesign, { kind: "paper" }>,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.fillStyle = d.ink;
  ctx.strokeStyle = d.ink;
  if (d.pattern === "dots")
    for (let yy = y + 4, r = 0; yy < y + h; yy += 8, r++)
      for (let xx = x + (r % 2) * 4 + 3; xx < x + w; xx += 8) {
        ctx.beginPath();
        ctx.arc(xx, yy, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
  if (d.pattern === "stars")
    for (let yy = y + 6, r = 0; yy < y + h; yy += 12, r++)
      for (let xx = x + 5 + (r % 2) * 6; xx < x + w; xx += 12) star(ctx, xx, yy, 2.8, d.ink);
  if (d.pattern === "stripes") {
    ctx.lineWidth = 3;
    for (let k = -h; k < w; k += 9) {
      ctx.beginPath();
      ctx.moveTo(x + k, y + h);
      ctx.lineTo(x + k + h, y);
      ctx.stroke();
    }
  }
  if (d.pattern === "flakes") {
    ctx.lineWidth = 1;
    for (let yy = y + 6, r = 0; yy < y + h; yy += 13, r++)
      for (let xx = x + 6 + (r % 2) * 6; xx < x + w; xx += 13)
        for (let a = 0; a < 3; a++) {
          const c = Math.cos(a * 1.047) * 3.2,
            s = Math.sin(a * 1.047) * 3.2;
          ctx.beginPath();
          ctx.moveTo(xx - c, yy - s);
          ctx.lineTo(xx + c, yy + s);
          ctx.stroke();
        }
  }
  if (d.pattern === "twine") {
    ctx.lineWidth = 1;
    for (let k = 0; k < w; k += 6) {
      ctx.beginPath();
      ctx.moveTo(x + k, y);
      ctx.lineTo(x + k + 2, y + h);
      ctx.stroke();
    }
  }
  if (d.pattern === "checks")
    for (let yy = y, r = 0; yy < y + h; yy += 8, r++)
      for (let xx = x + (r % 2) * 8; xx < x + w; xx += 16) ctx.fillRect(xx, yy, 8, 8);
}

function bow(ctx: CanvasRenderingContext2D, x: number, y: number, col: string) {
  ctx.fillStyle = col;
  ctx.strokeStyle = "rgba(29,29,27,0.8)";
  ctx.lineWidth = 1.2;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + s * 8, y - 5, 9, 5.5, s * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + s * 2, y);
    ctx.lineTo(x + s * 7.5, y + 8.5);
    ctx.lineTo(x + s * 3, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y - 3, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** Papier-Geschenk mit Unterkante Mitte im Ursprung (logische 90-px-Grösse). */
function paperGift(
  ctx: CanvasRenderingContext2D,
  d: Extract<GiftDesign, { kind: "paper" }>,
  withBow: boolean,
) {
  const W = 72,
    LID = 9,
    DEPTH = 8,
    fh = 34;
  const x = -W / 2,
    y = -fh;
  ctx.fillStyle = shade(d.paper, 0.72);
  ctx.beginPath();
  ctx.moveTo(x + W, y);
  ctx.lineTo(x + W + DEPTH, y - LID);
  ctx.lineTo(x + W + DEPTH, -LID);
  ctx.lineTo(x + W, 0);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, W, fh);
  ctx.clip();
  ctx.fillStyle = d.paper;
  ctx.fillRect(x, y, W, fh);
  pattern(ctx, d, x, y, W, fh);
  const lg = ctx.createLinearGradient(0, y, 0, 0);
  lg.addColorStop(0, "rgba(255,255,255,0.18)");
  lg.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = lg;
  ctx.fillRect(x, y, W, fh);
  ctx.restore();
  ctx.fillStyle = shade(d.paper, 1.12);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + DEPTH, y - LID);
  ctx.lineTo(x + W + DEPTH, y - LID);
  ctx.lineTo(x + W, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = d.ribbon;
  ctx.fillRect(-5, y, 10, fh);
  ctx.fillRect(x, y + fh / 2 - 4, W, 8);
  ctx.beginPath();
  ctx.moveTo(-5, y);
  ctx.lineTo(-5 + DEPTH, y - LID);
  ctx.lineTo(5 + DEPTH, y - LID);
  ctx.lineTo(5, y);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + W, y + fh / 2 - 4);
  ctx.lineTo(x + W + DEPTH, y + fh / 2 - 4 - LID);
  ctx.lineTo(x + W + DEPTH, y + fh / 2 + 4 - LID);
  ctx.lineTo(x + W, y + fh / 2 + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(29,29,27,0.85)";
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, y);
  ctx.lineTo(x + DEPTH, y - LID);
  ctx.lineTo(x + W + DEPTH, y - LID);
  ctx.lineTo(x + W + DEPTH, -LID);
  ctx.lineTo(x + W, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + W, y);
  ctx.lineTo(x + W + DEPTH, y - LID);
  ctx.moveTo(x + W, y);
  ctx.lineTo(x + W, 0);
  ctx.stroke();
  if (withBow) bow(ctx, DEPTH / 2, y - LID / 2, d.ribbon);
}

/** Bisheriges Paket-Bild (unverändert) bzw. dessen Platzhalter. (x, y) = linke obere Ecke des Bildrahmens. */
export function drawPaket(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  const h = hOf(w);
  const img = getImage(ASSETS.geschenkturm.paket);
  if (img) {
    ctx.drawImage(img, x, y, w, h);
    return;
  }
  const k = w / PK_W;
  ctx.fillStyle = "#c8955a";
  ctx.fillRect(x, y + 4 * k, w, h - 4 * k);
  ctx.fillStyle = "#ffed00";
  ctx.fillRect(x + w / 2 - 8 * k, y + 4 * k, 16 * k, h - 4 * k);
  ctx.fillRect(x, y + h / 2 - 6 * k, w, 12 * k);
}

/**
 * Geschenk im Bildrahmen des bisherigen Pakets zeichnen: (x, y) = linke obere Ecke, w = Rahmenbreite (90).
 * Der sichtbare Körper liegt wie bei paket.png zwischen 28 % und 84 % der Höhe.
 */
export function drawGift(
  ctx: CanvasRenderingContext2D,
  d: GiftDesign,
  x: number,
  y: number,
  w: number,
  withBow = true,
) {
  if (d.kind === "paket") {
    drawPaket(ctx, x, y, w);
    return;
  }
  const h = hOf(w),
    k = w / 90;
  ctx.save();
  ctx.translate(x + w / 2, y + VB * h);
  ctx.scale(k, ((VB - VT) * h) / 43);
  paperGift(ctx, d, withBow);
  ctx.restore();
}
