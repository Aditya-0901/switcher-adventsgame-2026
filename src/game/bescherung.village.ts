/**
 * Bescherung «Schlittenfahrt» – Dorf: sechs Weihnachtshaus-Stile auf den drei Spiel-Grundrissen (gleiche Grösse und
 * Kaminposition wie haus_1..3, damit die Spielgeometrie unverändert bleibt), Kamine, Strasse, Schneeränder, Hügel.
 * Reine Zeichenfunktionen (im Code gezeichnet, keine Bilddateien); die Szene legt sie einmal als Bitmap ab.
 */
import { ASSETS } from "@/game/assets";

type Ctx = CanvasRenderingContext2D;
const B = ASSETS.bescherung;

export type HouseStyle = {
  wall: string;
  trim: string;
  roof: string;
  door: string;
  timber?: boolean;
  icing?: boolean;
  tree?: boolean;
};
/** Rotes Holzhaus, nordisch Blau, Fachwerk, grünes Häuschen, Lebkuchenhaus, weisses Chalet. */
export const HOUSE_STYLES: readonly HouseStyle[] = [
  { wall: "#b8433a", trim: "#f5e9d6", roof: "#4b2c26", door: "#2f4d3a", tree: true },
  { wall: "#3f6f9a", trim: "#f2f4f8", roof: "#2a3346", door: "#a8323e" },
  { wall: "#efe2c8", trim: "#5a3a24", roof: "#6b3b2a", door: "#2f4d3a", timber: true, tree: true },
  { wall: "#3f7a5a", trim: "#f6efe0", roof: "#3a2a24", door: "#f2c14e" },
  { wall: "#9a6238", trim: "#ffffff", roof: "#5a3420", door: "#a8323e", icing: true, tree: true },
  { wall: "#f4f1ea", trim: "#a8323e", roof: "#7a2a30", door: "#3f6f9a" },
];
/** Reihenfolge der Stile im Spiel: Nachbarn sehen immer verschieden aus. */
export const STYLE_ORDER = [1, 0, 2, 3, 4, 5] as const;

/** Grundriss eines Hauses (logische px) – identisch mit den bisherigen Hausbildern. */
export const houseSize = (v: number) => ({ w: B.haeuser[v]!.w, h: B.haeuser[v]!.h });
/** Rand der Haus-Bitmap um den Grundriss (Dachüberstand, Eiszapfen, Baum). */
export const HOUSE_PAD = { l: 10, r: 22, t: 4, b: 2 } as const;
/** Fenster relativ zur Hausecke (für Licht nach der Bescherung). */
export function houseWindows(v: number) {
  const { w, h } = houseSize(v);
  const wallTop = h * 0.46,
    wy = wallTop + (h - wallTop) * 0.3;
  return [
    { x: w * 0.22, y: wy, w: 18, h: 20 },
    { x: w * 0.78 - 18, y: wy, w: 18, h: 20 },
  ];
}
/** Dachkante relativ zur Hausecke: u = 0 … 1 von links nach rechts (für Lichterketten). */
export function roofEdge(v: number, u: number) {
  const { w, h } = houseSize(v);
  const wallTop = h * 0.46;
  return { x: w * u, y: wallTop + 12 - (1 - Math.abs(u - 0.5) * 2) * (wallTop - 4) };
}

export function sparkle(ctx: Ctx, x: number, y: number, r: number, col: string) {
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.28 : r,
      a = (i * Math.PI) / 4;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
}

/** Haus ohne Kamin (der Kamin steht dahinter), unbeleuchtet. Ursprung = Hausecke oben links. */
export function paintHouse(ctx: Ctx, v: number, style: number) {
  const st = HOUSE_STYLES[style % HOUSE_STYLES.length]!;
  const { w, h } = houseSize(v);
  const wallTop = h * 0.46,
    bottom = h;
  // Wand
  ctx.fillStyle = st.wall;
  ctx.fillRect(6, wallTop, w - 12, bottom - wallTop);
  if (st.timber) {
    ctx.strokeStyle = st.trim;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(6, wallTop + 18);
    ctx.lineTo(w - 6, wallTop + 18);
    ctx.moveTo(8, wallTop);
    ctx.lineTo(w / 2, bottom);
    ctx.moveTo(w - 8, wallTop);
    ctx.lineTo(w / 2, bottom);
    ctx.stroke();
  }
  // Dach mit Schnee und Eiszapfen
  ctx.fillStyle = st.roof;
  ctx.beginPath();
  ctx.moveTo(-4, wallTop + 6);
  ctx.lineTo(w / 2, 6);
  ctx.lineTo(w + 4, wallTop + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#f6f9fe";
  ctx.beginPath();
  ctx.moveTo(-8, wallTop + 8);
  ctx.lineTo(w / 2, 1);
  ctx.lineTo(w + 8, wallTop + 8);
  ctx.lineTo(w + 2, wallTop + 14);
  ctx.lineTo(w / 2, 14);
  ctx.lineTo(-2, wallTop + 14);
  ctx.closePath();
  ctx.fill();
  for (let x = 2; x < w - 2; x += 9) {
    ctx.beginPath();
    ctx.moveTo(x, wallTop + 10);
    ctx.lineTo(x + 3, wallTop + 18 + ((x * 7) % 6));
    ctx.lineTo(x + 6, wallTop + 10);
    ctx.fill();
  }
  if (st.icing) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 8; x < w - 8; x += 12) {
      ctx.moveTo(x + 12, bottom - 4);
      ctx.arc(x + 6, bottom - 4, 6, 0, Math.PI, true);
    }
    ctx.stroke();
  }
  // Fenster (dunkel; Licht kommt nach der Bescherung als eigene Ebene)
  for (const win of houseWindows(v)) {
    ctx.fillStyle = "#4e4638";
    ctx.fillRect(win.x, win.y, win.w, win.h);
    ctx.fillStyle = "rgba(255,200,110,0.22)";
    ctx.fillRect(win.x, win.y, win.w, win.h);
    ctx.fillStyle = st.trim;
    ctx.fillRect(win.x + win.w / 2 - 1, win.y, 2, win.h);
    ctx.fillRect(win.x, win.y + win.h / 2 - 1, win.w, 2);
    ctx.fillStyle = "#f6f9fe";
    ctx.fillRect(win.x - 2, win.y + win.h, win.w + 4, 4);
  }
  // Tür mit Kranz
  const dx = w / 2 - 11;
  ctx.fillStyle = st.door;
  ctx.beginPath();
  ctx.moveTo(dx, bottom);
  ctx.lineTo(dx, bottom - 23);
  ctx.arc(dx + 11, bottom - 23, 11, Math.PI, 0);
  ctx.lineTo(dx + 22, bottom);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#2f6b3a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(dx + 11, bottom - 22, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#c8323e";
  ctx.fillRect(dx + 9, bottom - 17, 4, 3);
  // Lichterkette (aus) entlang des Dachs
  for (let i = 0; i < 9; i++) {
    const p = roofEdge(v, i / 8);
    ctx.fillStyle = "rgba(90,80,70,0.8)";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tannenbaum neben dem Haus
  if (st.tree) {
    const tx = w - 2,
      tb = bottom;
    ctx.fillStyle = "#1f5a3a";
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(tx - 14 + k * 3, tb - 8 - k * 12);
      ctx.lineTo(tx, tb - 30 - k * 12);
      ctx.lineTo(tx + 14 - k * 3, tb - 8 - k * 12);
      ctx.fill();
    }
    sparkle(ctx, tx, tb - 56, 4, "#ffd34d");
  }
}

/** Kamin 26 × 46 (Backstein oder Gold), Ursprung = linke Oberkante. */
export function paintChimney(ctx: Ctx, gold: boolean) {
  ctx.fillStyle = gold ? "#e6b93a" : "#8a3b2c";
  ctx.fillRect(0, 0, 26, 46);
  ctx.fillStyle = gold ? "#ffe37a" : "#a24a37";
  for (let y = 6; y < 46; y += 8) ctx.fillRect((y / 8) % 2 < 1 ? 2 : 8, y, 10, 2);
  ctx.fillStyle = "#f4f7fc";
  ctx.beginPath();
  ctx.ellipse(13, 1, 16, 5, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Strassenstreifen (Breite = Periode), y 0 = Oberkante bei Welt-y 606: Asphalt, Schneestaub, Rand- und Mittellinien. */
export const ROAD_PERIOD = 840;
export const ROAD_TOP = 606;
export const ROAD_H = 138;
export function paintRoad(ctx: Ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, ROAD_H);
  g.addColorStop(0, "#3a4258");
  g.addColorStop(1, "#2b3247");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ROAD_PERIOD, ROAD_H);
  ctx.fillStyle = "rgba(235,242,252,0.16)";
  for (let i = 0; i < 80; i++)
    ctx.fillRect((i * 37) % ROAD_PERIOD, 6 + ((i * 53) % 120), 14 + (i % 4) * 6, 2);
  ctx.fillStyle = "#f4f7fc";
  ctx.fillRect(0, 6, ROAD_PERIOD, 3);
  ctx.fillRect(0, 125, ROAD_PERIOD, 3);
  for (let x = 0; x < ROAD_PERIOD; x += 70) ctx.fillRect(x, 64, 38, 4);
}
/** Vorderer Schneerand (Periode 840) ab Welt-y 732, Höhe 40 – darunter Schneefläche. */
export const BANK_TOP = 732;
export function paintBank(ctx: Ctx) {
  ctx.fillStyle = "#eef3fa";
  ctx.beginPath();
  ctx.moveTo(0, 40);
  for (let x = 0; x <= ROAD_PERIOD; x += 10)
    ctx.lineTo(x, 10 + Math.sin((x / ROAD_PERIOD) * Math.PI * 2 * 10) * 4);
  ctx.lineTo(ROAD_PERIOD, 40);
  ctx.closePath();
  ctx.fill();
}
/** Hügelzug (Periode 780) als geschlossene Fläche, y 0 = Kamm-Grundlinie. */
export const HILL_PERIOD = 780;
export function paintHills(ctx: Ctx, col: string, amp: number, waves: number, h: number) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= HILL_PERIOD; x += 6) {
    const u = (x / HILL_PERIOD) * Math.PI * 2;
    ctx.lineTo(
      x,
      amp + 4 - amp * (0.5 + 0.5 * Math.sin(u * waves)) - 6 * Math.sin(u * (waves * 2 + 1)),
    );
  }
  ctx.lineTo(HILL_PERIOD, h);
  ctx.closePath();
  ctx.fill();
}
