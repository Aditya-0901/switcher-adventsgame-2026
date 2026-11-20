/**
 * Farbenlager – Lagerhalle (Teil der Szene, nur Zeichnen). Weihnachtliches Kleiderlager in drei Ebenen:
 *  - hinten: Holzdecke mit Sparren, Putzwand, zwei Fenster mit Winternacht (leicht weichgezeichnet = Tiefe),
 *  - Mitte: hohe Holzregale mit gefalteten Shirts in den Lagerfarben, Original-Produktfotos, Kartons und Paketen,
 *    Holzdielenboden mit Teppich, zwei geschmückte Tannen mit Geschenken,
 *  - vorne (bleibt in der Szene): Förderband, Kisten, Produkte.
 * Die Ebenen werden einmal pro Bühnengrösse vorgezeichnet; pro Frame kommen nur kleine Bewegungen dazu
 * (Kränze und Kugeln pendeln, Lichter funkeln, Schnee vor den Fenstern, sehr langsame Parallaxe). Alles hängt an der
 * Animationszeit der Szene (steht bei reduzierter Bewegung still) und nutzt eigenen Zufall (decoRandom).
 * Das Band und die Kisten-Bereiche bleiben frei; Spiellogik und Trefferflächen werden nicht berührt.
 */
import { ASSETS, decoRandom, drawAsset, getImage, type Asset } from "./assets";
import type { farbenlagerLayout } from "./viewport";
import { glowSprite } from "./tauchgang.fx";

type Layout = ReturnType<typeof farbenlagerLayout>;
type Canvas = HTMLCanvasElement;
const W = 390;
/** Randzugabe links/rechts für die Parallaxe (px). */
export const BLEED = 8;

const C = {
  woodDark: "#4a2f1c",
  wood: "#8a5a34",
  woodLight: "#b47c4a",
  woodEdge: "#cf9a63",
  green: "#21463a",
  greenMid: "#2f6247",
  red: "#b3263a",
  redDark: "#7d1626",
  cream: "#f3e7cc",
  plaster: "#e8d6b2",
  gold: "#f2c14e",
  card: "#c8955c",
  cardSide: "#a8773f",
  cardTop: "#ddb07a",
};
/** Lagerfarben (wie die Spielfarben) plus Switcher-Gelb und Rot als Akzent. */
const SHIRT = ["#b9a6dc", "#bdbdb8", "#2f6f86", "#f6f3ec", "#283a66", "#ffd400", "#b8323e"];
const DARK_SHIRT = ["#2f6f86", "#283a66", "#b8323e", "#8a8a86"];

const mkCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** Bilder, die in den vorgezeichneten Ebenen vorkommen (für das Nachzeichnen, sobald sie geladen sind). */
export const WAREHOUSE_ART: Asset[] = [
  ...Object.values(ASSETS.produkteFarbenlager).flat(),
  ASSETS.common.wal,
  ASSETS.geschenkturm.paket,
  ASSETS.bescherung.geschenk,
];
export const artLoaded = () => WAREHOUSE_ART.filter((a) => getImage(a)).length;

/** Geometrie der Halle relativ zum Spiel-Layout (gleiche Anker wie Band und Kisten). */
export function hall(H: number, L: Layout) {
  const top = L.band.y - 150; // HUD-Versatz
  const boxTop = L.box.left.y;
  const boxBot = L.box.left.y + L.box.left.h;
  const treeBase = H - Math.max(18, (H - (L.box.down.y + L.box.down.h)) * 0.6);
  // Normal (Handy, Desktop): Regale stehen über den Seitenkisten, der Regalfuss liegt hinter ihnen.
  // Kompakt (sehr niedrige Bühne, z. B. Tablet quer zur Breite skaliert): über den Kisten ist kein Platz für Regale –
  // Fenster werden niedriger, die Regale laufen hinter den Kisten weiter und zeigen darunter ein volles Fach.
  const compact = boxTop + 26 - (top + 218) < 100;
  const winTop = top + 122;
  const winBot = compact ? Math.max(winTop + 46, Math.min(top + 200, boxTop - 16)) : top + 200;
  const beamY = compact ? winBot + 6 : top + 206;
  const sTop = beamY + 12;
  const sBase = compact ? Math.min(boxBot + 84, H - 110) : boxTop + 26; // Regalfuss = Bodenlinie
  const levels = Math.max(1, Math.floor((sBase - sTop) / 68));
  const levelH = (sBase - sTop) / levels;
  const treeTop = compact ? sBase - 24 : boxBot + 16;
  return {
    top,
    winTop,
    winBot,
    beamY,
    sTop,
    sBase,
    levels,
    levelH,
    treeBase,
    treeTop,
    H,
    compact,
    boxTop,
    boxBot,
  };
}
type Hall = ReturnType<typeof hall>;

/** Regale: links bis an den Bandrahmen, rechts ab dem Bandrahmen (Band 121…269 bleibt frei). */
const UNITS: [number, number][] = [
  [-6, 114],
  [276, 396],
];
const WINDOWS: [number, number][] = [
  [16, 104],
  [286, 374],
];

// ---------------------------------------------------------------------------------------------------------------
// Hintere Ebene
// ---------------------------------------------------------------------------------------------------------------
export function bakeFar(H: number, L: Layout, d: number): Canvas | null {
  if (typeof document === "undefined") return null;
  const k = d * 0.6; // etwas weicher als der Rest (Tiefenschärfe)
  const c = mkCanvas((W + BLEED * 2) * k, H * k);
  const g = c.getContext("2d");
  if (!g) return null;
  g.setTransform(k, 0, 0, k, BLEED * k, 0);
  const h = hall(H, L);
  // Wand: warmer Putz, unten dunkelgrüne Täfelung
  const wall = g.createLinearGradient(0, h.top, 0, h.sBase);
  wall.addColorStop(0, "#d9c39a");
  wall.addColorStop(0.35, C.plaster);
  wall.addColorStop(1, "#caa979");
  g.fillStyle = wall;
  g.fillRect(-BLEED, 0, W + BLEED * 2, H);
  g.fillStyle = C.green;
  g.fillRect(-BLEED, h.sBase - 70, W + BLEED * 2, 70);
  // Decke: Holzbretter mit Sparren, die zur Hallenmitte laufen
  const ceil = g.createLinearGradient(0, 0, 0, h.winTop - 6);
  ceil.addColorStop(0, "#3a2414");
  ceil.addColorStop(1, "#6b4527");
  g.fillStyle = ceil;
  g.fillRect(-BLEED, 0, W + BLEED * 2, h.winTop - 6);
  g.strokeStyle = "rgba(20,10,4,0.35)";
  g.lineWidth = 1;
  for (let y = 10; y < h.winTop - 6; y += 13) {
    g.beginPath();
    g.moveTo(-BLEED, y);
    g.lineTo(W + BLEED, y);
    g.stroke();
  }
  const vx = W / 2,
    vy = h.winTop + 140;
  for (const x of [-60, 20, 100, 290, 370, 450]) {
    g.fillStyle = C.woodDark;
    g.beginPath();
    const x1 = vx + (x - vx) * 0.55;
    g.moveTo(x - 9, 0);
    g.lineTo(x + 9, 0);
    g.lineTo(x1 + 5, h.winTop - 6);
    g.lineTo(x1 - 5, h.winTop - 6);
    g.fill();
  }
  void vy;
  // Traufbalken unter der Decke
  g.fillStyle = C.woodDark;
  g.fillRect(-BLEED, h.winTop - 10, W + BLEED * 2, 7);
  // Fenster: Winternacht, verschneite Dächer, Mondlicht, Frost in den Ecken
  for (const [x0, x1] of WINDOWS) windowPane(g, x0, h.winTop + 2, x1 - x0, h.winBot - h.winTop);
  // Warmes Licht aus der Halle auf der Wand
  g.globalCompositeOperation = "lighter";
  const glow = g.createRadialGradient(W / 2, h.beamY, 10, W / 2, h.beamY, 260);
  glow.addColorStop(0, "rgba(255,200,120,0.18)");
  glow.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = glow;
  g.fillRect(-BLEED, 0, W + BLEED * 2, H);
  g.globalCompositeOperation = "source-over";
  return c;
}

function windowPane(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  const path = () => {
    g.beginPath();
    g.moveTo(x, y + h);
    g.lineTo(x, y + r);
    g.arc(x + r, y + r, r, Math.PI, 0);
    g.lineTo(x + w, y + h);
    g.closePath();
  };
  // Laibung
  g.save();
  g.fillStyle = C.woodDark;
  g.beginPath();
  g.moveTo(x - 5, y + h + 4);
  g.lineTo(x - 5, y + r);
  g.arc(x + r, y + r, r + 5, Math.PI, 0);
  g.lineTo(x + w + 5, y + h + 4);
  g.closePath();
  g.fill();
  path();
  g.clip();
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, "#14284a");
  sky.addColorStop(0.7, "#2c4f7c");
  sky.addColorStop(1, "#5b7ea6");
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);
  // Mond
  const moon = g.createRadialGradient(x + w * 0.72, y + h * 0.3, 2, x + w * 0.72, y + h * 0.3, 22);
  moon.addColorStop(0, "rgba(255,248,220,0.95)");
  moon.addColorStop(0.25, "rgba(255,248,220,0.5)");
  moon.addColorStop(1, "rgba(255,248,220,0)");
  g.fillStyle = moon;
  g.fillRect(x, y, w, h);
  // verschneite Dächer und Tannen draussen
  g.fillStyle = "#1c3354";
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + h * 0.78);
  g.lineTo(x + w * 0.22, y + h * 0.62);
  g.lineTo(x + w * 0.44, y + h * 0.78);
  g.lineTo(x + w * 0.62, y + h * 0.7);
  g.lineTo(x + w * 0.8, y + h * 0.58);
  g.lineTo(x + w, y + h * 0.74);
  g.lineTo(x + w, y + h);
  g.fill();
  g.fillStyle = "#eef4fb";
  g.beginPath();
  g.moveTo(x, y + h * 0.78);
  g.lineTo(x + w * 0.22, y + h * 0.62);
  g.lineTo(x + w * 0.44, y + h * 0.78);
  g.lineTo(x + w * 0.44, y + h * 0.81);
  g.lineTo(x + w * 0.22, y + h * 0.66);
  g.lineTo(x, y + h * 0.81);
  g.fill();
  for (const [tx, s] of [
    [0.58, 0.16],
    [0.9, 0.2],
  ] as const) {
    g.fillStyle = "#16304c";
    g.beginPath();
    g.moveTo(x + w * tx, y + h * (0.98 - s * 1.6));
    g.lineTo(x + w * (tx + s * 0.5), y + h);
    g.lineTo(x + w * (tx - s * 0.5), y + h);
    g.fill();
  }
  // Warme Fenster in der Ferne
  g.fillStyle = "rgba(255,206,110,0.85)";
  g.fillRect(x + w * 0.3, y + h * 0.84, 3, 3);
  g.fillRect(x + w * 0.68, y + h * 0.8, 3, 3);
  // Frost in den unteren Ecken
  for (const fx of [x, x + w]) {
    const fr = g.createRadialGradient(fx, y + h, 2, fx, y + h, 26);
    fr.addColorStop(0, "rgba(240,248,255,0.85)");
    fr.addColorStop(1, "rgba(240,248,255,0)");
    g.fillStyle = fr;
    g.fillRect(x, y, w, h);
  }
  g.restore();
  // Sprossen und Bank
  g.save();
  g.strokeStyle = C.cream;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + r, y + 2);
  g.lineTo(x + r, y + h);
  g.moveTo(x, y + r + 4);
  g.lineTo(x + w, y + r + 4);
  g.stroke();
  g.lineWidth = 2.5;
  path();
  g.stroke();
  g.fillStyle = C.woodLight;
  g.fillRect(x - 8, y + h, w + 16, 5);
  g.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// Mittlere Ebene: Regale, Boden, Tannen
// ---------------------------------------------------------------------------------------------------------------
export function bakeMid(H: number, L: Layout, d: number): Canvas | null {
  if (typeof document === "undefined") return null;
  const c = mkCanvas((W + BLEED * 2) * d, H * d);
  const g = c.getContext("2d");
  if (!g) return null;
  g.setTransform(d, 0, 0, d, BLEED * d, 0);
  const h = hall(H, L);
  floor(g, h, L);
  UNITS.forEach(([x0, x1], side) => shelfUnit(g, h, x0, x1, side));
  crossBeam(g, h);
  // Auf dem Balken: links Pakete vor dem Fenster, rechts sitzt der Wal mit Mütze
  const top = h.beamY - 8;
  drawShadowed(g, ASSETS.geschenkturm.paket, 18, top - 34, 40, 34);
  drawShadowed(g, ASSETS.bescherung.geschenk, 58, top - 24, 28, 24);
  carton(g, 84, top, 24, 18, decoRandom(0x51), true);
  drawShadowed(g, ASSETS.common.wal, 300, top - 40, 66, 40);
  // Tannen in den unteren Ecken (neben der unteren Kiste, nie davor)
  const th = Math.min(176, h.treeBase - h.treeTop);
  if (th > 70) {
    tree(g, 52, h.treeBase, th, 0x7ee);
    tree(g, 338, h.treeBase, th, 0x7ef);
    gifts(g, 6, h.treeBase, false);
    gifts(g, 384, h.treeBase, true);
  }
  // Atmosphäre: Regale etwas zurückgenommen (oben und unten dunkler, Mitte warm) – die Band-Produkte bleiben das Hellste
  const air = g.createLinearGradient(0, h.beamY, 0, h.sBase);
  air.addColorStop(0, "rgba(40,24,12,0.3)");
  air.addColorStop(0.45, "rgba(40,24,12,0.14)");
  // kompakt: das sichtbare Fach liegt unten (unter den Kisten) – dort nur leicht abdunkeln
  air.addColorStop(0.8, h.compact ? "rgba(28,16,8,0.1)" : "rgba(28,16,8,0.3)");
  air.addColorStop(1, h.compact ? "rgba(28,16,8,0.22)" : "rgba(28,16,8,0.5)");
  g.fillStyle = air;
  for (const [x0, x1] of UNITS) g.fillRect(x0, h.beamY + 8, x1 - x0, h.sBase - h.beamY - 8);
  // Weicher Schatten hinter den Seitenkisten: sie heben sich klar vom Regal ab
  for (const pos of ["left", "right"] as const) {
    const b = L.box[pos];
    const cx = b.x + b.w / 2,
      cy = b.y + b.h * 0.55;
    const sh = g.createRadialGradient(cx, cy, 10, cx, cy, b.w * 0.75);
    sh.addColorStop(0, "rgba(20,10,4,0.5)");
    sh.addColorStop(1, "rgba(20,10,4,0)");
    g.fillStyle = sh;
    g.fillRect(cx - b.w, cy - b.w, b.w * 2, b.w * 2);
  }
  return c;
}

function floor(g: CanvasRenderingContext2D, h: Hall, L: Layout) {
  const y0 = h.sBase;
  const base = g.createLinearGradient(0, y0, 0, h.H);
  base.addColorStop(0, "#6e4527");
  base.addColorStop(1, "#4d2f19");
  g.fillStyle = base;
  g.fillRect(-BLEED, y0, W + BLEED * 2, h.H - y0);
  // Dielen laufen zur Hallenmitte
  const vx = W / 2,
    vy = y0 - 300;
  g.strokeStyle = "rgba(30,16,6,0.4)";
  g.lineWidth = 1.2;
  for (let i = -14; i <= 14; i++) {
    const xb = vx + i * 34;
    const t = (y0 - vy) / (h.H - vy);
    g.beginPath();
    g.moveTo(vx + (xb - vx) * t, y0);
    g.lineTo(xb, h.H);
    g.stroke();
  }
  g.strokeStyle = "rgba(255,220,170,0.08)";
  for (let y = y0 + 14, n = 0; y < h.H; y += 12 + n * 3, n++) {
    g.beginPath();
    g.moveTo(-BLEED, y);
    g.lineTo(W + BLEED, y);
    g.stroke();
  }
  // Festlicher Teppich unter dem Bandende (rot, Creme- und Grünbordüre), perspektivisch
  const ty = L.box.down.y + 26,
    by = h.H + 4;
  const rug = (inset: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(112 + inset, ty + inset * 0.6);
    g.lineTo(278 - inset, ty + inset * 0.6);
    g.lineTo(316 - inset * 1.2, by);
    g.lineTo(74 + inset * 1.2, by);
    g.closePath();
    g.fill();
  };
  rug(0, C.cream);
  rug(4, C.greenMid);
  rug(8, C.red);
  g.strokeStyle = "rgba(243,231,204,0.35)";
  g.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    g.beginPath();
    g.moveTo(120 + 30 * t, ty + 5 + (by - ty) * t);
    g.lineTo(270 - 30 * t, ty + 5 + (by - ty) * t);
    g.stroke();
  }
  // Warmer Lichtschein auf dem Boden
  const pool = g.createRadialGradient(W / 2, y0 + 60, 10, W / 2, y0 + 60, 230);
  pool.addColorStop(0, "rgba(255,196,110,0.22)");
  pool.addColorStop(1, "rgba(255,196,110,0)");
  g.fillStyle = pool;
  g.fillRect(-BLEED, y0, W + BLEED * 2, h.H - y0);
  // Schatten am Regalfuss
  const sh = g.createLinearGradient(0, y0, 0, y0 + 26);
  sh.addColorStop(0, "rgba(20,10,4,0.55)");
  sh.addColorStop(1, "rgba(20,10,4,0)");
  g.fillStyle = sh;
  g.fillRect(-BLEED, y0, W + BLEED * 2, 26);
}

function shelfUnit(g: CanvasRenderingContext2D, h: Hall, x0: number, x1: number, side: number) {
  const w = x1 - x0;
  const r = decoRandom(0x5e1f + side * 97);
  // Rückwand der Fächer (dunkel, gibt Tiefe)
  const back = g.createLinearGradient(0, h.sTop, 0, h.sBase);
  back.addColorStop(0, "#2c1c11");
  back.addColorStop(1, "#3d2817");
  g.fillStyle = back;
  g.fillRect(x0, h.sTop, w, h.sBase - h.sTop);
  // Fächer befüllen (von unten nach oben), danach Böden und Pfosten davor
  for (let i = 0; i < h.levels; i++) {
    const yb = h.sBase - 12 - i * h.levelH; // Oberkante des Bodens dieses Fachs
    const room = h.levelH - 10;
    // Licht von vorne oben im Fach
    const lit = g.createLinearGradient(0, yb - room, 0, yb);
    lit.addColorStop(0, "rgba(0,0,0,0.35)");
    lit.addColorStop(1, "rgba(255,190,120,0.08)");
    g.fillStyle = lit;
    g.fillRect(x0, yb - room, w, room);
    // zwei Fächer pro Ebene (links/rechts vom Mittelpfosten); unterste Ebene ruhiger (hinter den Spielkisten)
    const mx = x0 + w / 2;
    // Fach überwiegend hinter den Spielkisten: ruhiger Inhalt (normal: unterste Ebene wie bisher)
    const lvTop = yb - h.levelH + 12;
    const hidden = (Math.min(yb, h.boxBot) - Math.max(lvTop, h.boxTop)) / (yb - lvTop);
    const low = h.compact ? hidden > 0.5 : i === 0;
    fillLevel(g, x0 + 9, mx - 5, yb, room, r, side * 7 + i * 2, low);
    fillLevel(g, mx + 6, x1 - 9, yb, room, r, side * 7 + i * 2 + 1, low);
  }
  // Böden
  for (let i = 0; i <= h.levels; i++) {
    const y = h.sBase - 12 - i * h.levelH;
    g.fillStyle = C.wood;
    g.fillRect(x0, y, w, 7);
    g.fillStyle = C.woodEdge;
    g.fillRect(x0, y, w, 2);
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(x0, y + 7, w, 3);
  }
  // Sockel (grün) und Pfosten
  g.fillStyle = C.green;
  g.fillRect(x0, h.sBase - 5, w, 5);
  for (const px of [x0, x0 + w / 2 - 3, x1 - 7]) {
    const post = g.createLinearGradient(px, 0, px + 7, 0);
    post.addColorStop(0, C.woodLight);
    post.addColorStop(0.5, C.woodEdge);
    post.addColorStop(1, C.wood);
    g.fillStyle = post;
    g.fillRect(px, h.sTop - 4, 7, h.sBase - h.sTop + 4);
  }
}

/** Ein Fach füllen: gefaltete Stapel, Original-Produktfotos, Kartons, Pakete – feste Mischung pro Fach. */
function fillLevel(
  g: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  yb: number,
  room: number,
  r: (a: number, b: number) => number,
  idx: number,
  low: boolean,
) {
  const products = Object.values(ASSETS.produkteFarbenlager).flat();
  let x = x0 + 1;
  let n = 0;
  const kinds = [
    ["stack", "photo", "stack", "carton"],
    ["carton", "stack", "stack", "photo"],
    ["photo", "stack", "carton", "stack"],
    ["stack", "carton", "photo", "stack"],
  ][idx % 4]!;
  if (low) kinds.splice(0, kinds.length, "carton", "stack", "carton", "stack");
  // Hintere Reihe: dicht gestapelte Ware im Schatten des Fachs (Tiefe, das Lager wirkt voll)
  const palette = low ? DARK_SHIRT : SHIRT;
  for (let bx = x0 - 3; bx < x1 - 6;) {
    const bw = 16 + r(0, 7);
    const cnt = Math.max(2, Math.floor((room - 8) / 7) - Math.floor(r(0, 2)));
    if (r(0, 1) < 0.3) carton(g, bx, yb - 2, bw + 4, Math.min(room - 8, cnt * 7), r, false);
    else foldedStack(g, bx, yb - 2, bw, cnt, palette[Math.floor(r(0, palette.length))]!);
    bx += bw + 2;
  }
  g.fillStyle = "rgba(24,14,6,0.55)";
  g.fillRect(x0 - 4, yb - room, x1 - x0 + 8, room);
  while (x < x1 - 12 && n < 8) {
    const kind = kinds[n % kinds.length]!;
    if (kind === "stack") {
      const sw = 20 + r(0, 6);
      if (x + sw > x1) break;
      const count = Math.max(2, Math.min(Math.floor((room - 6) / 7), 3 + Math.floor(r(0, 3))));
      foldedStack(g, x, yb, sw, count, palette[Math.floor(r(0, palette.length))]!);
      x += sw + 2;
    } else if (kind === "photo") {
      const a = products[Math.floor(r(0, products.length)) % products.length]!;
      const ph = Math.min(room - 8, 40);
      const pw = (ph * a.w) / a.h;
      if (x + pw > x1) {
        x += 2;
        n++;
        continue;
      }
      drawShadowed(g, a, x, yb - ph, pw, ph);
      x += pw + 2;
    } else {
      const cw = 17 + r(0, 10),
        ch = Math.min(room - 6, 18 + r(0, 16));
      if (x + cw > x1) break;
      carton(g, x, yb, cw, ch, r, r(0, 1) < 0.4);
      x += cw + 2;
    }
    n++;
  }
}

function foldedStack(
  g: CanvasRenderingContext2D,
  x: number,
  yb: number,
  w: number,
  count: number,
  color: string,
) {
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.ellipse(x + w / 2, yb, w / 2 + 2, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < count; i++) {
    const y = yb - (i + 1) * 7;
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, y, w, 7, 2);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.28)";
    g.fillRect(x + 2, y + 1, w - 4, 1.2);
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(x, y + 5.5, w, 1.5);
    g.fillRect(x + w / 2 - 0.5, y + 1, 1, 5);
  }
  // Kragen des obersten Shirts und Switcher-gelbes Etikett
  const ty = yb - count * 7;
  g.strokeStyle = "rgba(0,0,0,0.3)";
  g.lineWidth = 1;
  g.beginPath();
  g.arc(x + w / 2, ty + 1, 3.2, 0.15, Math.PI - 0.15);
  g.stroke();
  g.fillStyle = "#ffd400";
  g.fillRect(x + w - 6, ty + 2, 3, 3);
}

function carton(
  g: CanvasRenderingContext2D,
  x: number,
  yb: number,
  w: number,
  h: number,
  r: (a: number, b: number) => number,
  ribbon: boolean,
) {
  const y = yb - h;
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.ellipse(x + w / 2, yb, w / 2 + 2, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.card;
  g.fillRect(x, y, w, h);
  g.fillStyle = C.cardSide;
  g.fillRect(x + w * 0.72, y, w * 0.28, h);
  g.fillStyle = C.cardTop;
  g.fillRect(x, y, w, 3);
  g.fillStyle = "rgba(255,236,200,0.5)";
  g.fillRect(x + w * 0.33, y, 5, h * 0.45);
  if (ribbon) {
    g.fillStyle = C.red;
    g.fillRect(x + w * 0.45, y, 3, h);
    g.fillRect(x, y + h * 0.45, w, 3);
    g.beginPath();
    g.ellipse(x + w * 0.45 - 3, y - 1, 4, 2.5, -0.5, 0, Math.PI * 2);
    g.ellipse(x + w * 0.45 + 6, y - 1, 4, 2.5, 0.5, 0, Math.PI * 2);
    g.fill();
  } else {
    g.fillStyle = "#f7f1e3";
    g.fillRect(x + 3, y + h - 9, Math.min(12, w * 0.4), 6);
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(x + 4.5, y + h - 7.5, Math.min(8, w * 0.3), 1);
    g.fillRect(x + 4.5, y + h - 5.5, Math.min(6, w * 0.22), 1);
  }
  void r;
}

function crossBeam(g: CanvasRenderingContext2D, h: Hall) {
  const y = h.beamY - 8;
  const beam = g.createLinearGradient(0, y, 0, y + 16);
  beam.addColorStop(0, C.woodEdge);
  beam.addColorStop(0.25, C.woodLight);
  beam.addColorStop(1, C.wood);
  g.fillStyle = beam;
  g.fillRect(-BLEED, y, W + BLEED * 2, 16);
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(-BLEED, y + 16, W + BLEED * 2, 4);
  g.fillStyle = "#3a2414";
  for (let x = 8; x < W; x += 46) {
    g.beginPath();
    g.arc(x, y + 8, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  // Tannengirlande entlang des Balkens mit roten Schleifen an den Pfosten
  for (let x = -BLEED; x < W + BLEED; x += 6) {
    const sag = Math.abs(Math.sin((x / 64) * Math.PI)) * 7;
    g.fillStyle = Math.round(x / 6) % 2 ? "#2a5f3f" : "#3b7a52";
    g.beginPath();
    g.ellipse(x, y + 18 + sag, 6, 4.5, Math.round(x / 6) % 2 ? 0.5 : -0.5, 0, Math.PI * 2);
    g.fill();
  }
  for (const bx of [0, 64, 128, 256, 320, 384]) bow(g, bx, y + 16);
}

function bow(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = C.red;
  g.beginPath();
  g.ellipse(x - 5, y, 5.5, 3.5, -0.4, 0, Math.PI * 2);
  g.ellipse(x + 5, y, 5.5, 3.5, 0.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.redDark;
  g.beginPath();
  g.moveTo(x - 1, y + 1);
  g.lineTo(x - 5, y + 11);
  g.lineTo(x - 2, y + 10);
  g.lineTo(x + 1, y + 1);
  g.moveTo(x + 1, y + 1);
  g.lineTo(x + 5, y + 11);
  g.lineTo(x + 2, y + 10);
  g.fill();
  g.fillStyle = "#d8424f";
  g.beginPath();
  g.arc(x, y, 2.4, 0, Math.PI * 2);
  g.fill();
}

function tree(g: CanvasRenderingContext2D, cx: number, yb: number, th: number, seed: number) {
  const r = decoRandom(seed);
  const potH = Math.min(22, th * 0.13);
  // Holzkübel
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.ellipse(cx, yb, 30, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.red;
  g.beginPath();
  g.moveTo(cx - 16, yb - potH);
  g.lineTo(cx + 16, yb - potH);
  g.lineTo(cx + 12, yb);
  g.lineTo(cx - 12, yb);
  g.fill();
  g.fillStyle = C.gold;
  g.fillRect(cx - 16, yb - potH, 32, 3);
  // Zweige in vier Etagen
  const tTop = yb - th;
  const tiers = 4;
  const halfW = Math.min(46, th * 0.3);
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers,
      t1 = (i + 1.35) / tiers;
    const yTop = tTop + (th - potH) * t0 * 0.92;
    const yBot = Math.min(yb - potH + 2, tTop + (th - potH) * t1 * 0.8);
    const wBot = halfW * (0.45 + 0.55 * ((i + 1) / tiers));
    const body = g.createLinearGradient(cx - wBot, 0, cx + wBot, 0);
    body.addColorStop(0, "#2f7a4d");
    body.addColorStop(0.6, "#1f5a3a");
    body.addColorStop(1, "#163f2a");
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(cx, yTop);
    g.lineTo(cx + wBot, yBot);
    for (let s = 1; s <= 5; s++) {
      const xs = cx + wBot - (2 * wBot * s) / 5;
      g.quadraticCurveTo(xs + wBot / 5, yBot + 5, xs, yBot);
    }
    g.closePath();
    g.fill();
    // Schnee-/Lichtkante
    g.strokeStyle = "rgba(235,245,240,0.35)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx - 2, yTop + 3);
    g.lineTo(cx - wBot + 3, yBot - 1);
    g.stroke();
  }
  // Goldband
  g.strokeStyle = "rgba(242,193,78,0.85)";
  g.lineWidth = 1.6;
  for (let i = 1; i < 4; i++) {
    const y = tTop + (th - potH) * (i / 4) * 0.85;
    const ww = halfW * (0.3 + 0.6 * (i / 4));
    g.beginPath();
    g.moveTo(cx - ww, y + 6);
    g.quadraticCurveTo(cx, y + 14, cx + ww, y);
    g.stroke();
  }
  // Kugeln
  const cols = [C.red, C.gold, C.cream, "#2f6f86", C.red];
  for (let i = 0; i < 12; i++) {
    const ty = r(0.2, 0.92);
    const y = tTop + (th - potH) * ty * 0.9;
    const half = halfW * ty * 0.8;
    const x = cx + r(-half, half);
    g.fillStyle = cols[i % cols.length]!;
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.beginPath();
    g.arc(x - 1, y - 1, 0.9, 0, Math.PI * 2);
    g.fill();
  }
}

function gifts(g: CanvasRenderingContext2D, x: number, yb: number, right: boolean) {
  const s = right ? -1 : 1;
  drawShadowed(g, ASSETS.geschenkturm.paket, right ? x - 36 : x, yb - 30, 36, 30);
  // kleines rotes Geschenk mit Goldband
  const gx = right ? x - 58 : x + 32,
    gw = 22,
    gh = 18;
  g.fillStyle = C.red;
  g.fillRect(gx, yb - gh, gw, gh);
  g.fillStyle = C.gold;
  g.fillRect(gx + gw / 2 - 1.5, yb - gh, 3, gh);
  g.fillRect(gx, yb - gh * 0.55, gw, 3);
  void s;
}

function drawShadowed(
  g: CanvasRenderingContext2D,
  a: Asset,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  g.fillStyle = "rgba(0,0,0,0.3)";
  g.beginPath();
  g.ellipse(x + w / 2, y + h, w / 2, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  if (getImage(a)) drawAsset(g, a, x, y, w, h);
  else {
    g.fillStyle = a.color;
    g.globalAlpha = 0.6;
    g.beginPath();
    g.roundRect(x + w * 0.1, y + h * 0.15, w * 0.8, h * 0.85, 4);
    g.fill();
    g.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Bewegte Details pro Frame
// ---------------------------------------------------------------------------------------------------------------
type Bulb = { x: number; y: number; c: string; ph: number };
type Swing = {
  x: number;
  y: number;
  len: number;
  ph: number;
  kind: "wreath" | "bauble";
  c: string;
};

export class WarehouseDecor {
  bulbs: Bulb[] = [];
  private swings: Swing[] = [];
  private flakes: { x: number; y: number; v: number; ph: number }[] = [];
  private stars: { x: number; y: number }[] = [];
  private h!: Hall;
  private wreath: Canvas | null = null;

  layout(H: number, L: Layout) {
    const h = hall(H, L);
    this.h = h;
    const r = decoRandom(0xb0b5);
    const cols = ["#ffd86b", "#ff8a6b", "#9fe3ff", "#c6f28a", "#ffd86b"];
    this.bulbs = [];
    // Lichterkette entlang der Girlande auf dem Balken
    const by = h.beamY - 8 + 20;
    for (let x = 4; x < W; x += 16) {
      if (x > 124 && x < 266) continue; // über dem Band nur Haube
      const sag = Math.abs(Math.sin((x / 64) * Math.PI)) * 7;
      this.bulbs.push({
        x,
        y: by + sag,
        c: cols[Math.floor(x / 16) % cols.length]!,
        ph: r(0, 6.28),
      });
    }
    // Lichter an den Tannen
    const th = Math.min(176, h.treeBase - h.treeTop);
    this.stars = [];
    if (th > 70) {
      for (const cx of [52, 338]) {
        const tTop = h.treeBase - th;
        this.stars.push({ x: cx, y: tTop - 2 });
        for (let i = 0; i < 14; i++) {
          const ty = r(0.15, 0.9);
          const half = Math.min(46, th * 0.3) * ty * 0.85;
          this.bulbs.push({
            x: cx + r(-half, half),
            y: tTop + th * ty * 0.8,
            c: cols[i % cols.length]!,
            ph: r(0, 6.28),
          });
        }
      }
    }
    // Kränze an den Regalen, Kugeln am Balken
    // Kränze und Kugeln hängen vor den Regalen; in der kompakten Halle lägen sie hinter den Spielkisten – dort weglassen.
    this.swings = h.compact
      ? []
      : [
          { x: 54, y: h.beamY + 10, len: 10, ph: 0.2, kind: "wreath", c: C.red },
          { x: 336, y: h.beamY + 10, len: 10, ph: 1.7, kind: "wreath", c: C.red },
          { x: 12, y: h.beamY + 10, len: 22, ph: 0.9, kind: "bauble", c: C.gold },
          { x: 100, y: h.beamY + 10, len: 30, ph: 2.4, kind: "bauble", c: C.red },
          { x: 290, y: h.beamY + 10, len: 26, ph: 3.1, kind: "bauble", c: C.gold },
          { x: 378, y: h.beamY + 10, len: 18, ph: 4.0, kind: "bauble", c: C.red },
        ];
    this.flakes = Array.from({ length: 28 }, () => ({
      x: r(0, 1),
      y: r(0, 1),
      v: r(0.05, 0.12),
      ph: r(0, 6.28),
    }));
    this.wreath = bakeWreath();
  }

  /** Schnee vor den Fenstern (hintere Ebene, gleicher Versatz wie sie). */
  drawFar(ctx: CanvasRenderingContext2D, anim: number, reduce: boolean, ox: number) {
    const h = this.h;
    if (!h) return;
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    WINDOWS.forEach(([x0, x1], wi) => {
      const w = x1 - x0,
        r = w / 2,
        y = h.winTop + 2,
        hh = h.winBot - h.winTop;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x0 + ox, y + hh);
      ctx.lineTo(x0 + ox, y + r);
      ctx.arc(x0 + ox + r, y + r, r, Math.PI, 0);
      ctx.lineTo(x1 + ox, y + hh);
      ctx.closePath();
      ctx.clip();
      for (let i = wi; i < this.flakes.length; i += 2) {
        const f = this.flakes[i]!;
        const fy = reduce ? f.y : (f.y + anim * f.v) % 1;
        const fx = f.x + (reduce ? 0 : Math.sin(anim * 0.8 + f.ph) * 0.03);
        ctx.fillRect(x0 + ox + fx * w, y + fy * hh, 1.6, 1.6);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  /** Kränze und Kugeln pendeln, Lichter funkeln, Sterne auf den Tannen (mittlere Ebene). */
  drawMid(
    ctx: CanvasRenderingContext2D,
    anim: number,
    reduce: boolean,
    quality: number,
    ox: number,
  ) {
    if (!this.h) return;
    ctx.save();
    ctx.translate(ox, 0);
    for (const s of this.swings) {
      const a =
        reduce || quality >= 2
          ? 0
          : Math.sin(anim * 1.3 + s.ph) * (s.kind === "wreath" ? 0.05 : 0.09);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(a);
      ctx.strokeStyle = s.kind === "wreath" ? C.redDark : "rgba(240,220,170,0.8)";
      ctx.lineWidth = s.kind === "wreath" ? 2 : 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, s.len);
      ctx.stroke();
      if (s.kind === "wreath") {
        if (this.wreath) ctx.drawImage(this.wreath, -19, s.len - 2, 38, 38);
      } else {
        ctx.fillStyle = s.c;
        ctx.beginPath();
        ctx.arc(0, s.len + 5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#c9a227";
        ctx.fillRect(-2, s.len - 1, 4, 2.5);
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.beginPath();
        ctx.arc(-1.6, s.len + 3.4, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Sterne auf den Tannen
    for (const st of this.stars) {
      const pulse = reduce ? 1 : 0.8 + 0.2 * Math.sin(anim * 1.6);
      const gl = glowSprite("#ffd86b");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.6 * pulse;
      if (gl) ctx.drawImage(gl, st.x - 16, st.y - 16, 32, 32);
      ctx.restore();
      star(ctx, st.x, st.y, 7);
    }
    // Lichter
    ctx.globalCompositeOperation = "lighter";
    for (const b of this.bulbs) {
      const tw = reduce ? 0.8 : 0.55 + 0.45 * Math.sin(anim * 2.2 + b.ph);
      const gl = glowSprite(b.c);
      ctx.globalAlpha = 0.6 * tw;
      if (gl) ctx.drawImage(gl, b.x - 8, b.y - 8, 16, 16);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = b.c;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "#ffd84a";
  ctx.strokeStyle = "#b8860b";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    const px = x + Math.cos(a) * rr,
      py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** Tannenkranz mit roter Schleife und Beeren, einmal vorgezeichnet. */
function bakeWreath(): Canvas | null {
  if (typeof document === "undefined") return null;
  const c = mkCanvas(76, 76);
  const g = c.getContext("2d");
  if (!g) return null;
  g.scale(2, 2);
  const r = decoRandom(0x3ea7);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    g.fillStyle = i % 2 ? "#2a5f3f" : "#3b7a52";
    g.beginPath();
    g.ellipse(19 + Math.cos(a) * 12, 19 + Math.sin(a) * 12, 6, 3.6, a + 1.2, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 9; i++) {
    const a = r(0, Math.PI * 2);
    g.fillStyle = "#d42d3f";
    g.beginPath();
    g.arc(19 + Math.cos(a) * 12, 19 + Math.sin(a) * 12, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  bow(g, 19, 6);
  return c;
}
