// Zentrale Zuordnung aller Grafiken. Dateien liegen als @2x-PNG unter
// public/assets/<ordner>/<datei>.png und werden mit logischer Grösse (w × h) gezeichnet.
// Fehlt eine Datei, zeichnet das Spiel eine farbige Platzhalterform in gleicher Grösse.

export type Asset = { src: string; w: number; h: number; color: string; label: string };

const mk = (folder: string, file: string, w: number, h: number, color: string, extension = "png"): Asset => ({
  src: `/assets/${folder}/${file}.${extension}`,
  w,
  h,
  color,
  label: file,
});

const C = "00_Gemeinsam";
const T = "01_Tauchgang";
const F = "02_Farbenlager";
const G = "03_Geschenkturm";
const B = "04_Bescherung";
const PR = "06_Produkte";

/** Printed box labels are part of the artwork; sorting still uses the true colour. */
export const farbenlagerBoxAsset = (color: string, label: string, pos: "left" | "right" | "down"): Asset =>
  mk(`${F}/neu`, `kiste_${color}_${label}_${pos === "left" ? "rechts" : "links"}`, 120, 105, "#8b6b45");

export const ASSETS = {
  common: {
    logo: mk(C, "logo_switcher", 240, 54, "#1d1d1b"),
    wal: mk(C, "wal_muetze", 300, 183, "#2f5d7c"),
    walOhneMuetze: mk(C, "wal_ohne_muetze", 300, 152, "#2f5d7c"),
    herzVoll: mk(C, "herz_voll", 24, 22, "#e2445c"),
    herzLeer: mk(C, "herz_leer", 24, 22, "#c1bfc1"),
  },
  /** Tauchgang-Produkte (auch Ergebnis-Screen). */
  products: [
    mk(PR, "produkt_bristol_olive", 160, 186, "#7c7a7c"),
    mk(PR, "produkt_manchester_gris_chine", 158, 220, "#7c7a7c"),
    mk(PR, "produkt_oxford_lavender", 160, 214, "#7c7a7c"),
    mk(PR, "produkt_new_montreal_petrol", 160, 209, "#7c7a7c"),
    mk(PR, "produkt_new_cortina_noir_chine", 127, 220, "#7c7a7c"),
    mk(PR, "produkt_pablo_blue_soul", 160, 177, "#7c7a7c"),
    mk(PR, "produkt_bob_petrol", 160, 177, "#7c7a7c"),
    mk(PR, "produkt_lincon_lavender", 71, 220, "#7c7a7c"),
    mk(PR, "produkt_bryan_ebony_chine", 86, 220, "#7c7a7c"),
  ],
  /** Farbenlager-Produkte nach Farb-ID. */
  produkteFarbenlager: {
    lavender: [mk(PR, "produkt_york_lavender", 160, 195, "#7c7a7c"), mk(PR, "produkt_oxford_lavender", 160, 214, "#7c7a7c"), mk(PR, "produkt_pablo_lavender", 160, 180, "#7c7a7c")],
    gris_chine: [mk(PR, "produkt_bristol_gris_chine", 160, 186, "#7c7a7c"), mk(PR, "produkt_manchester_gris_chine", 158, 220, "#7c7a7c"), mk(PR, "produkt_pablo_gris_chine", 160, 180, "#7c7a7c")],
    blanc: [mk(PR, "produkt_pablo_blanc", 160, 180, "#7c7a7c"), mk(PR, "produkt_london_blanc", 160, 179, "#7c7a7c")],
    petrol: [mk(PR, "produkt_new_vancouver_petrol", 160, 209, "#7c7a7c"), mk(PR, "produkt_oxford_petrol", 160, 209, "#7c7a7c"), mk(PR, "produkt_york_petrol", 160, 200, "#7c7a7c")],
    marine: [mk(PR, "produkt_new_montreal_marine", 160, 209, "#7c7a7c"), mk(PR, "produkt_pablo_marine", 160, 184, "#7c7a7c")],
  } as Record<string, Asset[]>,
  tauchgang: {
    bg: mk(T, "bg_himmel_wasser", 390, 844, "#1b5c7a"),
    eisFern: mk(T, "layer_eis_fern", 780, 40, "rgba(230,242,248,0.85)"),
    lichtstrahlen: mk(T, "layer_lichtstrahlen", 780, 608, "rgba(255,255,255,0.04)"),
    grundFern: mk(T, "layer_meeresgrund_fern", 780, 180, "rgba(20,60,70,0.55)"),
    grundNah: mk(T, "layer_meeresgrund_nah", 780, 60, "#c9b98a"),
    wasserlinie: mk(T, "layer_wasserlinie", 780, 26, "rgba(255,255,255,0.35)"),
    fels: [
      mk(T, "hindernis_fels_1", 180, 180, "#5a5f63"),
      mk(T, "hindernis_fels_2", 140, 120, "#6b6f72"),
      mk(T, "hindernis_fels_3", 130, 240, "#4f5457"),
    ],
    hai: mk(T, "hindernis_hai", 170, 66, "#7c8a96"),
    eisscholle: mk(T, "eisscholle", 140, 64, "#eef6fa"),
    eisschollEisbaer: mk(T, "eisscholle_eisbaer", 140, 112, "#eef6fa"),
    eisbaer: mk(T, "eisbaer", 120, 59, "#fbfbf7"),
    herzBlase: mk(T, "pickup_herz_blase", 60, 60, "rgba(255,255,255,0.5)"),
    luftblase: mk(T, "deko_luftblase", 16, 16, "rgba(255,255,255,0.45)"),
    seetang: [mk(T, "deko_seetang_1", 40, 150, "#3f7a4a"), mk(T, "deko_seetang_2", 40, 110, "#4d8a52")],
    fontaene: mk(T, "effekt_fontaene", 60, 90, "rgba(220,240,255,0.85)"),
    glow: mk(T, "effekt_glow", 100, 100, "rgba(255,237,0,0.35)"),
  },
  farbenlager: {
    bg: mk(F, "bg_lager", 390, 844, "#a3b4a8"),
    bandRahmen: mk(F, "band_rahmen", 148, 500, "#7c7a7c"),
    bandKachel: mk(F, "band_kachel", 124, 100, "#c1bfc1"),
    kistePetrol: mk(F, "kiste_petrol", 104, 128, "#1f6a73"),
    kisteOcean: mk(F, "kiste_ocean", 104, 128, "#2c5b8f"),
    kisteRouge: mk(F, "kiste_rouge", 104, 128, "#a8323e"),
    kisteLeer: mk(`${F}/neu`, "kiste_leer", 120, 105, "#8b6b45"),
    pfeilLinks: mk(F, "pfeil_links", 48, 48, "#1d1d1b"),
    pfeilRechts: mk(F, "pfeil_rechts", 48, 48, "#1d1d1b"),
    pfeilUnten: mk(F, "pfeil_unten", 48, 48, "#1d1d1b"),
  },
  geschenkturm: {
    bg: mk(G, "bg_himmel", 390, 844, "#bfe0ef"),
    berge: mk(G, "layer_berge", 390, 170, "#a3b4a8"),
    meerHinten: mk(G, "layer_meer_hinten", 780, 110, "#2c6f8f"),
    meerVorne: mk(G, "layer_meer_vorne", 780, 90, "#1f5a78"),
    wolken: [mk(G, "wolke_1", 190, 64, "#ffffff"), mk(G, "wolke_2", 160, 56, "#ffffff")],
    paket: mk(G, "paket", 112, 96, "#ffed00"),
    aufhaengung: mk(G, "aufhaengung", 20, 20, "#1d1d1b"),
    spritzer: mk(G, "effekt_spritzer", 120, 60, "#ffffff"),
    perfekt: mk(G, "effekt_perfekt", 64, 64, "#ffed00"),
  },
  bescherung: {
    bg: mk(B, "bg_nachthimmel", 390, 844, "#1a2340"),
    sterne: mk(B, "layer_sterne", 390, 460, "rgba(255,255,255,0.1)"),
    huegel: mk(B, "layer_huegel", 780, 120, "#2d3a5c"),
    ufer: mk(B, "layer_ufer", 780, 90, "#f2f4f8"),
    wasser: mk(B, "layer_wasser", 780, 200, "#18324f"),
    haeuser: [
      mk(B, "haus_1", 124, 168, "#b07a45"),
      mk(B, "haus_2", 136, 204, "#a06d3c"),
      mk(B, "haus_3", 116, 150, "#bf8a52"),
    ],
    /** Kamin-Position relativ zur Hausecke oben links (Kamin hinter dem Haus zeichnen). */
    kaminAnker: [
      { x: 76, y: -3 },
      { x: 85, y: 0 },
      { x: 71, y: -6 },
    ],
    kamin: mk(B, "kamin", 26, 46, "#7a4f2a"),
    kaminGold: mk(B, "kamin_gold", 26, 46, "#e6c34a"),
    goldglow: mk(B, "effekt_goldglow", 80, 80, "rgba(255,237,0,0.35)"),
    lebkuchenherz: mk(B, "pickup_lebkuchenherz", 34, 32, "#a8323e"),
    walLebkuchen: mk(B, "wal_lebkuchen", 220, 140, "#b07a45"),
    geschenk: mk(B, "geschenk_klein", 56, 48, "#ffed00"),
    moewen: [1, 2, 3, 4].map((i) => mk(B, `moewe_${i}`, 80, 48, "#ffffff", "svg")),
    wind: mk(B, "effekt_wind", 80, 34, "rgba(255,255,255,0.6)"),
    schneeflocke: mk(B, "deko_schneeflocke", 14, 14, "#ffffff"),
  },
} as const;

// ---------- Canvas-Helfer ----------
const cache = new Map<string, HTMLImageElement | null>();

export function getImage(a: Asset): HTMLImageElement | null {
  if (typeof window === "undefined") return null;
  if (!cache.has(a.src)) {
    cache.set(a.src, null);
    const img = new Image();
    img.onload = () => cache.set(a.src, img);
    img.src = a.src;
  }
  return cache.get(a.src) ?? null;
}

export type PlaceholderShape = "rect" | "ellipse" | "whale" | "shark" | "rock" | "shirt";

export function drawAsset(
  ctx: CanvasRenderingContext2D,
  a: Asset,
  x: number,
  y: number,
  w?: number,
  h?: number,
  shape: PlaceholderShape = "rect",
) {
  const img = getImage(a);
  // Ohne explizite Grösse: geladenes @2x-Bild mit halber Pixelgrösse zeichnen.
  w ??= img ? img.naturalWidth / 2 : a.w;
  h ??= img ? img.naturalHeight / 2 : a.h;
  if (img) {
    ctx.drawImage(img, x, y, w, h);
    return;
  }
  ctx.save();
  ctx.fillStyle = a.color;
  ctx.beginPath();
  if (shape === "ellipse") {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === "whale") {
    ctx.ellipse(x + w * 0.55, y + h * 0.58, w * 0.42, h * 0.36, 0, 0, Math.PI * 2);
    ctx.moveTo(x + w * 0.18, y + h * 0.55);
    ctx.lineTo(x, y + h * 0.3);
    ctx.lineTo(x + w * 0.04, y + h * 0.8);
    ctx.fill();
    ctx.fillStyle = "#d9e6ee";
    ctx.beginPath();
    ctx.ellipse(x + w * 0.6, y + h * 0.75, w * 0.3, h * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c8323e";
    ctx.beginPath();
    ctx.moveTo(x + w * 0.55, y + h * 0.26);
    ctx.lineTo(x + w * 0.85, y + h * 0.3);
    ctx.lineTo(x + w * 0.62, y + h * 0.02);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x + w * 0.62, y + h * 0.04, h * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1d1d1b";
    ctx.beginPath();
    ctx.arc(x + w * 0.82, y + h * 0.5, h * 0.05, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === "shark") {
    ctx.ellipse(x + w * 0.5, y + h * 0.6, w * 0.45, h * 0.28, 0, 0, Math.PI * 2);
    ctx.moveTo(x + w * 0.45, y + h * 0.35);
    ctx.lineTo(x + w * 0.58, y);
    ctx.lineTo(x + w * 0.65, y + h * 0.38);
    ctx.moveTo(x + w * 0.92, y + h * 0.6);
    ctx.lineTo(x + w, y + h * 0.2);
    ctx.lineTo(x + w, y + h);
    ctx.fill();
  } else if (shape === "rock") {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w * 0.15, y + h * 0.3);
    ctx.lineTo(x + w * 0.5, y);
    ctx.lineTo(x + w * 0.85, y + h * 0.35);
    ctx.lineTo(x + w, y + h);
    ctx.fill();
  } else if (shape === "shirt") {
    ctx.moveTo(x + w * 0.3, y);
    ctx.lineTo(x, y + h * 0.2);
    ctx.lineTo(x + w * 0.12, y + h * 0.42);
    ctx.lineTo(x + w * 0.22, y + h * 0.36);
    ctx.lineTo(x + w * 0.22, y + h);
    ctx.lineTo(x + w * 0.78, y + h);
    ctx.lineTo(x + w * 0.78, y + h * 0.36);
    ctx.lineTo(x + w * 0.88, y + h * 0.42);
    ctx.lineTo(x + w, y + h * 0.2);
    ctx.lineTo(x + w * 0.7, y);
    ctx.quadraticCurveTo(x + w * 0.5, y + h * 0.15, x + w * 0.3, y);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.roundRect(x, y, w, h, Math.min(8, w / 4, h / 4));
    ctx.fill();
  }
  ctx.restore();
}

export const naturalSize = (a: Asset) => {
  const img = getImage(a);
  return img ? { w: img.naturalWidth / 2, h: img.naturalHeight / 2 } : { w: a.w, h: a.h };
};

/** Horizontal nahtlos kachelbare Ebene mit Parallax-Faktor zeichnen. */
export function drawTiled(
  ctx: CanvasRenderingContext2D,
  a: Asset,
  scroll: number,
  factor: number,
  y: number,
  viewW = 390,
  /** Optional: unterste Bildzeile bis zu diesem y verlängern (randloser Boden/Wasser auf hohen Screens). */
  extendTo?: number,
) {
  // Ganze Pixel + 1 px Überlappung gegen sichtbare Nähte; jede zweite Kachel gespiegelt,
  // damit die Ränder an der Naht deckungsgleich sind.
  const s = scroll * factor;
  const first = Math.floor(s / a.w);
  const prev = ctx.imageSmoothingEnabled;
  const top = Math.round(y);
  const extra = extendTo === undefined ? 0 : Math.ceil(extendTo - (top + a.h));
  const img = extra > 0 ? getImage(a) : null;
  ctx.imageSmoothingEnabled = true;
  const tile = () => {
    drawAsset(ctx, a, -1, 0, a.w + 1, a.h);
    if (extra <= 0) return;
    if (img) ctx.drawImage(img, 0, img.naturalHeight - 2, img.naturalWidth, 1, -1, a.h - 1, a.w + 1, extra + 1);
    else { ctx.fillStyle = a.color; ctx.fillRect(-1, a.h - 1, a.w + 1, extra + 1); }
  };
  for (let i = first; ; i++) {
    const x = Math.round(i * a.w - s);
    if (x >= viewW) break;
    ctx.save();
    if (i % 2 === 0) ctx.translate(x + 1, top);
    else { ctx.translate(x + a.w, top); ctx.scale(-1, 1); }
    tile();
    ctx.restore();
  }
  ctx.imageSmoothingEnabled = prev;
}

/**
 * Bild senkrecht stückweise gestreckt über die volle Breite zeichnen (randlose Hintergründe bei variabler Höhe).
 * knots: [Quell-y (logisch, 0…a.h), Ziel-y], aufsteigend. Abschnitte überlappen 1 px gegen Nähte.
 */
export function drawBands(ctx: CanvasRenderingContext2D, a: Asset, x: number, w: number, knots: [number, number][]) {
  const img = getImage(a);
  const first = knots[0], last = knots[knots.length - 1];
  if (!first || !last) return;
  if (!img) {
    ctx.fillStyle = a.color;
    ctx.fillRect(x, first[1], w, last[1] - first[1]);
    return;
  }
  const k = img.naturalHeight / a.h;
  for (let i = 0; i < knots.length - 1; i++) {
    const [s0, d0] = knots[i]!, [s1, d1] = knots[i + 1]!;
    if (s1 <= s0 || d1 <= d0) continue;
    const pad = i < knots.length - 2 ? 1 : 0;
    ctx.drawImage(img, 0, s0 * k, img.naturalWidth, Math.min(img.naturalHeight - s0 * k, (s1 - s0) * k), x, d0, w, d1 - d0 + pad);
  }
}

/**
 * Eigener Zufall für reine Deko (Schneeflocken, Luftblasen): hängt von der Bildschirmgrösse ab und darf
 * deshalb den Spiel-Zufall (Math.random: Häuser, Hindernisse, Teile) nicht verbrauchen – Fairness über Bildschirmgrössen.
 */
export function decoRandom(seed = 0x9e3779b9) {
  let s = seed >>> 0;
  return (a = 0, b = 1) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return a + (s / 4294967296) * (b - a);
  };
}
