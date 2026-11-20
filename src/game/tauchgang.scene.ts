/**
 * Tauchgang – Darstellung (nur Zeichnen): Tag/Nacht-Himmel, Sonne/Mond, Wasserfarbe, Licht, Lichtspiel, Kulisse,
 * Luftlücken, Eis, Objekte, Wal-Animation, Partikel, Warnhinweise. Liest den Spielzustand nur; Effekte nutzen
 * eigenen Zufall (decoRandom). Teure Bilder (Hintergrund je Schlüsselbild, Vignette, Sprites) werden einmal pro
 * Bühnengrösse erzeugt – pro Frame bleiben drawImage-Aufrufe, wenige Pfade und höchstens ein Verlauf.
 */
import {
  ASSETS,
  decoRandom,
  drawAsset,
  drawBands,
  drawTiled,
  getImage,
  type Asset,
} from "./assets";
import { getMask, outlineMask } from "./collision";
import { FLOE_H, FLOOR, SURF, W, WH, WW, WX, clamp01 } from "./tauchgang.config";
import {
  bob,
  floePose,
  gapsOf,
  objectPose,
  whalePose,
  type Obj,
  type State,
} from "./tauchgang.core";
import { HORIZON_Y, KEYS, blendAt, rgb, type Look, type SkyState } from "./tauchgang.daynight";
import {
  AIR_LOW,
  Flyers,
  OCEAN,
  Particles,
  Shake,
  drawGlint,
  glowSprite,
  raySprite,
  tinted,
  whaleAngle,
} from "./tauchgang.fx";
import { toScreen, type WorldView } from "./viewport";

/** Qualitätsstufe: 0 voll, 1 mittel, 2 sparsam (schwache Geräte). Spielablauf identisch, nur Deko-Umfang. */
export type Quality = 0 | 1 | 2;

/** Reaktionen des Wals und Bildschirm-Effekte (Sekunden, laufen ab). */
export type WhaleFx = {
  swim: number;
  squash: number;
  flash: number;
  flashKind: "hit" | "air";
  gulp: number;
  recoil: number;
  dodge: number;
  joy: number;
};

export type Frame = {
  s: State;
  sky: SkyState;
  fx: WhaleFx;
  parts: Particles;
  flyers: Flyers;
  shake: Shake;
  /** Umgebungs-Animation (s); steht bei reduzierter Bewegung still. */
  anim: number;
  started: boolean;
  reduce: boolean;
  quality: Quality;
  debug: boolean;
};

type Canvas = HTMLCanvasElement;
const makeCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
const mod = (v: number, m: number) => ((v % m) + m) % m;
/** Farbe auf 16er-Stufen gerastert: Sprite-Caches (glowSprite, drawGlint) bleiben über den ganzen Zyklus klein. */
const qrgb = (c: readonly [number, number, number]) =>
  rgb([Math.round(c[0] / 16) * 16, Math.round(c[1] / 16) * 16, Math.round(c[2] / 16) * 16]);
const RAYS = [
  { x: 30, w: 70, a: 0.13 },
  { x: 140, w: 120, a: 0.09 },
  { x: 255, w: 60, a: 0.14 },
  { x: 345, w: 100, a: 0.08 },
  { x: 95, w: 46, a: 0.1 },
  { x: 300, w: 140, a: 0.06 },
];
const RAY_PERIOD = 430;
const WEEDS = [
  { x: 18, i: 0, s: 1 },
  { x: 96, i: 1, s: 0.8 },
  { x: 205, i: 0, s: 0.72 },
  { x: 318, i: 1, s: 1.05 },
  { x: 430, i: 0, s: 0.9 },
];
const WEED_PERIOD = 520;

// ---------- Einmalige Sprites ----------
let causticTile: Canvas | null = null;
/** Nahtlos kachelbares Lichtnetz (Voronoi-Kanten), einmal erzeugt. */
function caustics(): Canvas | null {
  if (causticTile || typeof document === "undefined") return causticTile;
  const w = 192,
    h = 96;
  const c = makeCanvas(w, h);
  const g = c.getContext("2d");
  if (!g) return null;
  const r = decoRandom(0xca057);
  const pts = Array.from({ length: 14 }, () => [r(0, w), r(0, h)] as const);
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let d1 = 1e9,
        d2 = 1e9;
      for (const [px, py] of pts)
        for (const ox of [-w, 0, w])
          for (const oy of [-h, 0, h]) {
            const d = Math.hypot(x - px - ox, y - py - oy);
            if (d < d1) {
              d2 = d1;
              d1 = d;
            } else if (d < d2) d2 = d;
          }
      const edge = Math.max(0, 1 - (d2 - d1) / 7);
      // Oben und unten weich ausblenden: gekachelte Bänder ohne sichtbare Rechteck-Kanten.
      const fade = Math.sin((Math.PI * (y + 0.5)) / h) ** 1.2;
      const a = edge ** 2.2 * 255 * fade;
      const i = (y * w + x) * 4;
      img.data[i] = 220;
      img.data[i + 1] = 250;
      img.data[i + 2] = 255;
      img.data[i + 3] = a;
    }
  g.putImageData(img, 0, 0);
  causticTile = c;
  return c;
}

const beamCache = new Map<string, Canvas>();
/** Lichtsäule einer Luftlücke: oben hell, nach unten und zu den Seiten weich (Farbe gerastert). */
function beam(color: string): Canvas | null {
  const hit = beamCache.get(color);
  if (hit || typeof document === "undefined") return hit ?? null;
  const c = makeCanvas(64, 256);
  const g = c.getContext("2d");
  if (!g) return null;
  const across = g.createLinearGradient(0, 0, 64, 0);
  across.addColorStop(0, "rgba(0,0,0,0)");
  across.addColorStop(0.18, color);
  across.addColorStop(0.82, color);
  across.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = across;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = "destination-in";
  const down = g.createLinearGradient(0, 0, 0, 256);
  down.addColorStop(0, "rgba(0,0,0,1)");
  down.addColorStop(0.5, "rgba(0,0,0,0.35)");
  down.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = down;
  g.fillRect(0, 0, 64, 256);
  beamCache.set(color, c);
  return c;
}

const rayCache = new Map<string, Canvas>();
/** Lichtstrahl in einer Farbe (gerastert auf 16er-Stufen, damit der Zyklus nur wenige Varianten erzeugt). */
function colorRay(c: readonly [number, number, number]) {
  const q = c.map((v) => Math.round(v / 16) * 16) as unknown as [number, number, number];
  const key = q.join(",");
  const hit = rayCache.get(key);
  if (hit) return hit;
  const base = raySprite();
  if (!base) return null;
  const out = makeCanvas(base.width, base.height);
  const g = out.getContext("2d");
  if (!g) return null;
  g.drawImage(base, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = `rgb(${q[0]},${q[1]},${q[2]})`;
  g.fillRect(0, 0, out.width, out.height);
  rayCache.set(key, out);
  return out;
}

let moonSprite: Canvas | null = null;
function moon(): Canvas | null {
  if (moonSprite || typeof document === "undefined") return moonSprite;
  const c = makeCanvas(64, 64);
  const g = c.getContext("2d");
  if (!g) return null;
  const disc = g.createRadialGradient(26, 26, 2, 32, 32, 30);
  disc.addColorStop(0, "#fffef6");
  disc.addColorStop(0.75, "#e9eefb");
  disc.addColorStop(1, "#c9d3ec");
  g.fillStyle = disc;
  g.beginPath();
  g.arc(32, 32, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(150,165,200,0.28)";
  for (const [x, y, r] of [
    [22, 24, 6],
    [40, 36, 8],
    [30, 46, 4],
    [44, 20, 3.5],
  ] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  moonSprite = c;
  return c;
}

/** Hintergrund-Stufe für ein Schlüsselbild: Original-Bild + Himmel + Wasserfarbe + Tiefenlicht (Bühnen-px). */
function bakeBackground(
  look: Look,
  W0: number,
  H: number,
  dpr: number,
  V: WorldView,
): { c: Canvas; complete: boolean } | null {
  const c = makeCanvas(W0 * dpr, H * dpr);
  const g = c.getContext("2d");
  if (!g) return null;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sy = (y: number) => toScreen(V, 0, y).y;
  const T = ASSETS.tauchgang;
  const complete = !!getImage(T.bg);
  drawBands(g, T.bg, 0, W0, [
    [0, 0],
    [228, sy(228)],
    [238, sy(238)],
    [844, H],
  ]);
  const surf = sy(SURF);
  // Himmel: deckt das gemalte Himmelsblau fast ganz, die Struktur des Originals scheint leicht durch.
  const sky = g.createLinearGradient(0, 0, 0, surf);
  sky.addColorStop(0, rgb(look.skyTop));
  sky.addColorStop(
    0.62,
    rgb(
      look.skyTop.map((v, i) => (v + look.skyHorizon[i]!) / 2) as unknown as [
        number,
        number,
        number,
      ],
    ),
  );
  sky.addColorStop(1, rgb(look.skyHorizon));
  g.globalAlpha = 0.9;
  g.fillStyle = sky;
  g.fillRect(0, 0, W0, surf);
  // Wasser: Türkis/Saphir je nach Tageszeit über dem Original.
  const sea = g.createLinearGradient(0, surf, 0, H);
  sea.addColorStop(0, rgb(look.sea[0]));
  sea.addColorStop(0.18, rgb(look.sea[1]));
  sea.addColorStop(0.48, rgb(look.sea[2]));
  sea.addColorStop(1, rgb(look.sea[3]));
  g.globalAlpha = look.seaAlpha;
  g.fillStyle = sea;
  g.fillRect(0, surf, W0, H - surf);
  // Seitlich etwas dunkler (Tiefe statt flacher Fläche).
  g.globalAlpha = 1;
  const side = g.createLinearGradient(0, 0, W0, 0);
  side.addColorStop(0, "rgba(2,16,34,0.26)");
  side.addColorStop(0.45, "rgba(2,16,34,0)");
  side.addColorStop(1, "rgba(2,16,34,0.16)");
  g.fillStyle = side;
  g.fillRect(0, surf, W0, H - surf);
  return { c, complete };
}

function vignette(W0: number, H: number, surfY: number, color: string): Canvas | null {
  const c = makeCanvas(W0, H);
  const g = c.getContext("2d");
  if (!g) return null;
  const cy = surfY + (H - surfY) * 0.45;
  const r = g.createRadialGradient(
    W0 * 0.42,
    cy,
    Math.min(W0, H) * 0.25,
    W0 * 0.42,
    cy,
    Math.max(W0, H - surfY) * 0.8,
  );
  r.addColorStop(0, `rgba(${color},0)`);
  r.addColorStop(1, `rgba(${color},1)`);
  g.fillStyle = r;
  g.fillRect(0, surfY, W0, H - surfY);
  const bottom = g.createLinearGradient(0, H - 140, 0, H);
  bottom.addColorStop(0, `rgba(${color},0)`);
  bottom.addColorStop(1, `rgba(${color},0.7)`);
  g.fillStyle = bottom;
  g.fillRect(0, H - 140, W0, 140);
  return c;
}
function edgeGlow(W0: number, H: number, color: string): Canvas | null {
  const c = makeCanvas(W0, H);
  const g = c.getContext("2d");
  if (!g) return null;
  const r = g.createRadialGradient(W0 / 2, H / 2, H * 0.3, W0 / 2, H / 2, H * 0.62);
  r.addColorStop(0, `rgba(${color},0)`);
  r.addColorStop(1, `rgba(${color},0.55)`);
  g.fillStyle = r;
  g.fillRect(0, 0, W0, H);
  return c;
}

export class Scene {
  private H = 844;
  private V: WorldView = { k: 1, ox: 0, oy: 0, left: 0, bottom: 844 };
  private dpr = 1;
  private bgs = new Map<number, { c: Canvas; complete: boolean }>();
  private vig: Canvas | null = null;
  private hitVig: Canvas | null = null;
  private deepVig: Canvas | null = null;
  private iceTint = new Map<number, Canvas>();
  private stars: { x: number; y: number; z: number; ph: number }[];
  private snow: { x: number; y: number; z: number; ph: number }[];
  private bubbles: { x: number; y: number; r: number }[];
  private deco = decoRandom(0xb10b);

  constructor(
    private ctx: CanvasRenderingContext2D,
    private colors: {
      ink: string;
      shadow: string;
      underwater: string;
      debugWhale: string;
      debugObstacle: string;
    },
  ) {
    const r = decoRandom(0x57a75);
    this.stars = Array.from({ length: 44 }, () => ({
      x: r(-20, W + 20),
      y: r(70, HORIZON_Y - 8),
      z: r(0.3, 1),
      ph: r(0, 6.28),
    }));
    this.snow = Array.from({ length: 30 }, () => ({
      x: r(0, 600),
      y: r(SURF + 20, FLOOR - 20),
      z: r(0.3, 1),
      ph: r(0, 6.28),
    }));
    const d = this.deco;
    this.bubbles = Array.from({ length: 12 }, () => ({
      x: d(0, W),
      y: d(SURF, FLOOR),
      r: d(2, 6),
    }));
    for (const a of [
      ASSETS.tauchgang.bg,
      ASSETS.tauchgang.eisFern,
      ASSETS.tauchgang.lichtstrahlen,
      ASSETS.tauchgang.grundFern,
      ASSETS.tauchgang.grundNah,
      ASSETS.tauchgang.wasserlinie,
      ...ASSETS.tauchgang.seetang,
      ...ASSETS.tauchgang.fels,
      ASSETS.tauchgang.luftblase,
      ASSETS.tauchgang.fontaene,
      ASSETS.tauchgang.glow,
      ASSETS.tauchgang.eisbaer,
    ])
      getImage(a);
  }

  /** Bühne geändert: Caches neu (Hintergründe werden bei Bedarf je Schlüsselbild erzeugt). */
  resize(H: number, V: WorldView, dpr: number) {
    this.H = H;
    this.V = V;
    this.dpr = dpr;
    this.bgs.clear();
    const surfY = toScreen(V, 0, SURF).y;
    this.vig = vignette(W, H, surfY, "2,16,34");
    this.hitVig = edgeGlow(W, H, "255,40,70");
    this.deepVig = vignette(W, H, surfY, "3,14,40");
    for (const b of this.bubbles) b.x = this.deco(V.left, W);
  }

  /** Hintergrund eines Schlüsselbilds; `keep` = das andere Bild des aktuellen Paars (wird nie verdrängt). */
  private background(i: number, keep: number) {
    let b = this.bgs.get(i);
    if (b && !b.complete && getImage(ASSETS.tauchgang.bg)) b = undefined; // Bild inzwischen geladen
    if (!b) {
      const look = KEYS[i]!.look;
      const baked = bakeBackground(look, W, this.H, Math.min(this.dpr, 1.5), this.V);
      if (!baked) return null;
      b = baked;
      this.bgs.set(i, b);
      // Höchstens drei Stufen im Speicher: das aktuelle Paar bleibt, ältere andere Stufen werden verdrängt.
      for (const k of this.bgs.keys())
        if (this.bgs.size > 3 && k !== i && k !== keep) this.bgs.delete(k);
    }
    return b.c;
  }

  /** Deko-Blasen wie bisher (steigen auf, treiben mit dem Wasser). */
  tickDeco(dt: number, dx: number) {
    for (const b of this.bubbles) {
      b.y -= (20 + b.r * 6) * dt;
      b.x -= dx * 0.6;
      if (b.y < SURF + 10 || b.x < this.V.left - 10) {
        b.y = this.deco(FLOOR - 100, FLOOR);
        b.x = this.deco(this.V.left, W + 200);
      }
    }
  }

  render(F: Frame) {
    const { ctx, H, V } = this;
    const { s, sky, fx, anim, reduce, quality: Q } = F;
    const L = sky.look;
    const T = ASSETS.tauchgang;
    const night = clamp01(L.stars);

    // 1) Himmel + Wasser (vorberechnete Schlüsselbilder, exakt überblendet)
    const bl = blendAt(sky.f);
    const a = this.background(bl.i, bl.j),
      b = this.background(bl.j, bl.i);
    if (a) ctx.drawImage(a, 0, 0, W, H);
    if (b && bl.e > 0.002) {
      ctx.globalAlpha = bl.e;
      ctx.drawImage(b, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    const sh = reduce ? { x: 0, y: 0 } : F.shake.offset();
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.save();
    ctx.translate(V.ox, V.oy);
    ctx.scale(V.k, V.k);
    const tiled = (asset: Asset, f: number, y: number, extendTo?: number) => {
      ctx.save();
      ctx.translate(V.left, 0);
      drawTiled(ctx, asset, s.scroll + V.left / f, f, y, W - V.left, extendTo);
      ctx.restore();
    };

    // 2) Sterne, Mond, Sonne (hinter dem fernen Eis, nie über dem Horizont hinaus sichtbar)
    ctx.save();
    ctx.beginPath();
    ctx.rect(V.left - 10, -400, W - V.left + 20, HORIZON_Y + 6 + 400);
    ctx.clip();
    if (L.stars > 0.01) {
      const n = Q === 0 ? 44 : Q === 1 ? 26 : 12;
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < n; i++) {
        const p = this.stars[i]!;
        const tw = reduce ? 0.8 : 0.55 + 0.45 * Math.sin(anim * (1.2 + p.z) + p.ph);
        ctx.globalAlpha = L.stars * tw * (0.35 + 0.65 * p.z);
        const sz = 0.8 + p.z * 1.3;
        ctx.fillRect(p.x, p.y, sz, sz);
      }
      ctx.globalAlpha = 1;
    }
    const moonS = moon();
    if (sky.moon.alpha > 0.002 && moonS) {
      const g = glowSprite("#cfe0ff");
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.45 * sky.moon.alpha;
      if (g) ctx.drawImage(g, sky.moon.x - 46, sky.moon.y - 46, 92, 92);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = sky.moon.alpha;
      ctx.drawImage(moonS, sky.moon.x - 12, sky.moon.y - 12, 24, 24);
    }
    if (sky.sun.alpha > 0.002) {
      const warm = clamp01(1 - sky.sun.elevation * 1.6);
      const sunColor = qrgb([255, 246 - warm * 90, 214 - warm * 150]);
      const g = glowSprite(sunColor);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (0.6 + 0.3 * warm) * sky.sun.alpha;
      if (g) ctx.drawImage(g, sky.sun.x - 80, sky.sun.y - 80, 160, 160);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = sky.sun.alpha;
      ctx.fillStyle = sunColor;
      ctx.beginPath();
      ctx.arc(sky.sun.x, sky.sun.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    tiled(T.eisFern, 0.2, SURF - 40);

    // 3) Licht unter Wasser: Strahlen neigen sich zur Lichtquelle (Sonne/Mond), Farbe und Stärke je Tageszeit
    const lk = L.lightK;
    ctx.globalAlpha = 0.8 * lk;
    tiled(T.lichtstrahlen, 0.3, SURF);
    ctx.globalAlpha = 1;
    const tilt0 = -0.55 * ((sky.lightX - W / 2) / (W / 2)) * 0.6;
    const ray = colorRay(L.light);
    if (ray) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const nRays = Q === 0 ? 6 : Q === 1 ? 4 : 2;
      for (let i = 0; i < nRays; i++) {
        const r = RAYS[i]!;
        const tilt = tilt0 + (reduce ? 0 : Math.sin(anim * 0.25 + i) * 0.05);
        const alpha = r.a * lk * (reduce ? 0.85 : 0.75 + 0.25 * Math.sin(anim * 0.7 + i * 1.7));
        for (
          let x = mod(r.x - s.scroll * 0.12, RAY_PERIOD) + V.left - 90;
          x < W + 140;
          x += RAY_PERIOD
        ) {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(x, SURF - 4);
          ctx.transform(1, 0, tilt, 1, 0, 0);
          ctx.drawImage(ray, -r.w / 2, 0, r.w, 560);
          ctx.restore();
        }
      }
      ctx.restore();
    }
    // Lichtfenster an der Oberfläche über der Lichtquelle (Spiegelung von Sonne bzw. Mond)
    const lightGlow = glowSprite(qrgb(L.light));
    if (lightGlow) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const el = Math.max(
        sky.sun.elevation * sky.sun.alpha,
        sky.moon.elevation * sky.moon.alpha * 0.55,
      );
      ctx.globalAlpha = 0.35 * el;
      ctx.drawImage(lightGlow, sky.lightX - 120, SURF - 22, 240, 60);
      ctx.restore();
    }

    // 4) Lichtspiel: Wellenlinien unter der Oberfläche + Lichtnetz am Grund (zwei gegenläufige Lagen)
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = rgb(L.light);
    ctx.lineWidth = 1.5;
    for (let j = 0; j < 3; j++) {
      ctx.globalAlpha = (0.12 - j * 0.03) * (0.4 + 0.6 * lk);
      ctx.beginPath();
      const yb = SURF + 14 + j * 17;
      for (let x = V.left - 10; x <= W + 14; x += 14) {
        const y =
          yb +
          Math.sin(x * 0.05 + anim * 1.6 + j * 2 + s.scroll * 0.03) * 3 +
          Math.sin(x * 0.13 - anim * 1.1) * 2;
        if (x === V.left - 10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const tile = Q < 2 ? caustics() : null;
    if (tile) {
      const layers = Q === 0 ? 2 : 1;
      for (let j = 0; j < layers; j++) {
        ctx.globalAlpha = (j ? 0.1 : 0.14) * lk;
        const off = mod(s.scroll * (0.55 + j * 0.2) + anim * (j ? -9 : 7), 192);
        const y0 = FLOOR - 170 + j * 18;
        for (let x = V.left - off - 192; x < W; x += 192)
          ctx.drawImage(tile, x, y0, 192, 150 - j * 30);
        // Schwächer auch knapp unter der Oberfläche
        ctx.globalAlpha *= 0.55;
        for (let x = V.left - mod(off * 1.3, 192) - 192; x < W; x += 192)
          ctx.drawImage(tile, x, SURF + 6, 192, 70);
      }
    }
    ctx.restore();

    // 5) Ferne Kulisse: Fels-Silhouetten aus den Original-Grafiken im Dunst (eigene Parallaxe)
    if (Q < 2) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      for (let k = 0; k < 4; k++) {
        const ra = T.fels[k % 3]!;
        const img = getImage(ra);
        const sil =
          img && tinted(img, ra.src, Math.round(ra.w * 0.5), Math.round(ra.h * 0.5), "#0b3a63");
        if (!sil) continue;
        const w = ra.w * 0.5,
          h = ra.h * 0.5;
        for (let x = mod(60 + k * 170 - s.scroll * 0.32, 680) + V.left - 120; x < W + 40; x += 680)
          ctx.drawImage(sil, x, FLOOR - 120 - h + 40, w, h);
      }
      ctx.restore();
    }
    tiled(T.grundFern, 0.5, FLOOR - 140);
    const fog = ctx.createLinearGradient(0, FLOOR - 160, 0, FLOOR + 40);
    fog.addColorStop(0, rgb(L.haze, 0));
    fog.addColorStop(0.55, rgb(L.haze, 0.45));
    fog.addColorStop(1, rgb(L.haze, 0.6));
    ctx.fillStyle = fog;
    ctx.fillRect(V.left - 10, FLOOR - 160, W - V.left + 20, 200);
    for (const wd of WEEDS) {
      const asset = T.seetang[wd.i]!;
      const w = asset.w * wd.s,
        h = asset.h * wd.s;
      for (
        let x = mod(wd.x - s.scroll * 0.75, WEED_PERIOD) + V.left - 60;
        x < W + 60;
        x += WEED_PERIOD
      ) {
        for (let k = 0; k < 3; k++) {
          const kk = [1, 0.72, 0.55][k]!;
          ctx.save();
          ctx.translate(x + [0, 10, -9][k]!, FLOOR + 22);
          ctx.transform(
            1,
            0,
            (reduce ? 0 : Math.sin(anim * 1.1 + x * 0.02 + wd.x + k * 0.9)) * 0.12,
            1,
            0,
            0,
          );
          if (k === 1) ctx.scale(-1, 1);
          drawAsset(ctx, asset, (-w * kk) / 2, -h * kk, w * kk, h * kk);
          ctx.restore();
        }
      }
    }

    // 6) Schwebeteilchen; nachts leuchtendes Plankton (Biolumineszenz)
    const nSnow = Q === 0 ? 30 : Q === 1 ? 18 : 8;
    const bio = L.bio;
    const bioGlow = bio > 0.02 ? glowSprite("#6ff7ff") : null;
    for (let i = 0; i < nSnow; i++) {
      const p = this.snow[i]!;
      const x = mod(p.x - s.scroll * 0.35 * p.z - anim * 4 * p.z, 600) + V.left - 20;
      if (x > W + 4) continue;
      const y = p.y + (reduce ? 0 : Math.sin(anim * 0.6 + p.ph) * 6);
      const sz = 1 + 1.6 * p.z;
      const tw = reduce ? 0.85 : 0.7 + 0.3 * Math.sin(anim * 2 + p.ph);
      ctx.globalAlpha = (0.16 + 0.3 * p.z) * tw;
      ctx.fillStyle = "#e2f8ff";
      ctx.fillRect(x, y, sz, sz);
      if (bioGlow && i % 2 === 0) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = bio * (0.25 + 0.35 * p.z) * tw;
        const gs = 6 + 8 * p.z;
        ctx.drawImage(bioGlow, x - gs / 2, y - gs / 2, gs, gs);
        ctx.globalCompositeOperation = "source-over";
      }
    }
    ctx.globalAlpha = 1;
    for (const bb of this.bubbles) {
      const wobble = reduce ? 0 : Math.sin(anim * 2.2 + bb.r * 3 + bb.y * 0.02) * 2.5;
      ctx.globalAlpha = 0.5 + 0.5 * (1 - clamp01((bb.y - SURF) / (FLOOR - SURF)));
      drawAsset(ctx, T.luftblase, bb.x + wobble, bb.y, bb.r * 2, bb.r * 2, "ellipse");
    }
    ctx.globalAlpha = 1;

    // 7) Umgebungs-Tönung der Kulisse (Abendrot, Nachtblau) – vor Eis, Objekten und Wal: die bleiben klar lesbar
    // Warmes Licht wird im Wasser schnell geschluckt: Tönung am Himmel und an der Oberfläche voll, in der Tiefe
    // nur noch ein Viertel – die Tiefe bleibt blau (kein rosa Abgrund bei Sonnenuntergang).
    if (L.ambientA > 0.003) {
      const amb = ctx.createLinearGradient(0, SURF - 60, 0, FLOOR);
      amb.addColorStop(0, rgb(L.ambient, L.ambientA));
      amb.addColorStop(0.35, rgb(L.ambient, L.ambientA * 0.6));
      amb.addColorStop(1, rgb(L.ambient, L.ambientA * 0.22));
      ctx.fillStyle = amb;
      ctx.fillRect(V.left - 10, -400, W - V.left + 20, V.bottom + 400);
    }

    // 8) Luftlücken: leuchtende Säule genau so breit wie die offene Wasserfläche, Luftring an der Öffnung
    const urgency = F.started && !s.over ? clamp01((0.55 - s.air) / 0.55) : 0;
    const zoneColor = night > 0.5 ? "rgba(170,240,255,1)" : "rgba(200,248,255,1)";
    const col = beam(zoneColor);
    const tt = s.t + s.t0;
    for (const g of gapsOf(s)) {
      const gap = g.x1 - g.x0;
      if (g.x0 > W || g.x1 < V.left - 30) continue;
      const inside = WX - WW / 2 + 10 >= g.x0 && WX + WW / 2 - 10 <= g.x1;
      const pulse = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(tt * (2.4 + urgency * 3));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (col) {
        ctx.globalAlpha = 0.2 + 0.08 * pulse + urgency * 0.25 + (inside ? 0.14 : 0) + night * 0.06;
        ctx.drawImage(col, g.x0 - 10, SURF - 4, gap + 20, 330);
      }
      // Luftring: Ellipse an der Öffnung (Ziel zum Auftauchen)
      const cx = (g.x0 + g.x1) / 2;
      const rx = gap / 2 - 8,
        ry = 13;
      ctx.strokeStyle = zoneColor;
      ctx.lineWidth = inside ? 3.2 : 2.2;
      ctx.globalAlpha = 0.35 + 0.3 * pulse + urgency * 0.25 + (inside ? 0.2 : 0);
      ctx.beginPath();
      ctx.ellipse(cx, SURF + 6, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (!reduce) {
        const rp = mod(tt * 0.9, 1);
        ctx.globalAlpha = (1 - rp) * (0.25 + urgency * 0.25);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(
          cx,
          SURF + 6 + rp * 26,
          rx * (1 - rp * 0.35),
          ry * (1 - rp * 0.4),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
      ctx.restore();
      // Aufsteigende Blasen in der Säule
      const nb = Q === 2 ? 4 : 8;
      for (let k = 0; k < nb; k++) {
        const y = SURF + 260 - mod(tt * (30 + (k % 3) * 8) + k * 41, 260);
        const r = 7 + (k % 3) * 2.5;
        ctx.globalAlpha = 0.85 * clamp01((y - SURF) / 40);
        drawAsset(ctx, T.luftblase, g.x0 + gap * (0.12 + ((k * 0.37) % 0.76)), y, r, r, "ellipse");
      }
      ctx.globalAlpha = 1;
      // Luft knapp: Pfeile in der Säule zeigen nach oben
      if (s.air < AIR_LOW && urgency > 0) {
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let k = 0; k < 2; k++) {
          const cy = SURF + 150 - k * 34 - (reduce ? 0 : mod(s.t * 40, 34));
          ctx.globalAlpha = 0.35 + 0.35 * pulse;
          ctx.beginPath();
          ctx.moveTo(cx - 12, cy + 8);
          ctx.lineTo(cx, cy - 4);
          ctx.lineTo(cx + 12, cy + 8);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 9) Eisschollen (nachts mondbeschienen getönt; Form und Kollision unverändert) + Eisbären
    for (const f of s.floes) {
      if (f.x > W + 10 || f.x + f.w < V.left - 10) continue;
      const p = floePose(f);
      ctx.save();
      ctx.shadowColor = this.colors.shadow;
      ctx.shadowBlur = Q === 2 ? 0 : 9;
      ctx.shadowOffsetY = 5;
      drawAsset(ctx, T.eisscholle, p.x, p.y, p.w, p.h);
      ctx.restore();
      const img = getImage(T.eisscholle);
      if (img) {
        let c = this.iceTint.get(p.w);
        if (!c) {
          c = makeCanvas(p.w, p.h);
          const g = c.getContext("2d");
          if (g) {
            g.drawImage(img, 0, 0, c.width, c.height);
            g.globalCompositeOperation = "source-atop";
            g.fillStyle = this.colors.underwater;
            g.fillRect(0, 24, c.width, c.height - 24);
            this.iceTint.set(p.w, c);
          }
        }
        ctx.drawImage(c, p.x, p.y, p.w, p.h);
        if (L.ambientA > 0.01) {
          const moonlit = tinted(img, "eis", Math.round(p.w), Math.round(p.h), "#1d3a78");
          if (moonlit) {
            ctx.globalAlpha = Math.min(0.42, L.ambientA * 2);
            ctx.drawImage(moonlit, p.x, p.y, p.w, p.h);
            ctx.globalAlpha = 1;
          }
        }
      }
      outlineMask(ctx, getMask(T.eisscholle, p.w, p.h), p, this.colors.ink);
      if (f.bear) drawAsset(ctx, T.eisbaer, f.x + f.w / 2 - 36, SURF - 54, 72, 35.4, "ellipse");
    }
    tiled(T.wasserlinie, 1, SURF - 13);
    // Glitzern auf dem offenen Wasser (Farbe der Lichtquelle)
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const g of gapsOf(s)) {
      const gap = g.x1 - g.x0;
      if (g.x0 > W || g.x1 < V.left - 30) continue;
      for (let k = 0; k < 3; k++) {
        const tw = reduce ? 0.6 : 0.5 + 0.5 * Math.sin(anim * 3 + k * 2.1 + g.x0 * 0.01);
        ctx.globalAlpha = (0.25 + 0.55 * tw) * (0.5 + 0.5 * lk);
        drawGlint(
          ctx,
          g.x0 + gap * (0.25 + k * 0.25),
          SURF - 3 + (k % 2) * 3,
          1.6 + tw * 1.4,
          qrgb(L.light),
        );
      }
    }
    ctx.restore();

    // 10) Spielobjekte (nie getönt: immer klar erkennbar)
    for (const o of s.objs) this.drawObject(o, reduce, night);
    tiled(T.grundNah, 1, FLOOR, V.bottom);

    // 11) Wal
    this.drawWhale(F);

    F.parts.draw(ctx);
    if (F.debug) {
      const wm = getMask(ASSETS.common.wal, WW, WH, 4, "whale");
      outlineMask(ctx, wm, whalePose(s), this.colors.debugWhale);
      for (const f of s.floes)
        outlineMask(
          ctx,
          getMask(T.eisscholle, f.w, FLOE_H),
          floePose(f),
          this.colors.debugObstacle,
        );
      for (const o of s.objs)
        if (o.kind === "rock" || o.kind === "shark")
          outlineMask(
            ctx,
            getMask(o.asset, o.w, o.h, 0, o.kind === "rock" ? "rock" : "shark"),
            objectPose(o),
            this.colors.debugObstacle,
          );
    }
    if (s.fountain > 0) {
      const p = 1 - s.fountain / 0.9;
      const k = 1 + 0.35 * Math.sin(Math.min(1, p * 2) * (Math.PI / 2));
      const fw = 50 * k,
        fh = 80 * k;
      ctx.globalAlpha = Math.min(1, s.fountain * 2);
      drawAsset(
        ctx,
        T.fontaene,
        WX + 15 - fw / 2,
        SURF - 20 - fh - (0.9 - s.fountain) * 30,
        fw,
        fh,
        "ellipse",
      );
      ctx.globalAlpha = 1;
    }

    // 12) Hinweise am rechten Rand: Hai im Anmarsch (vor dem Erscheinen) und Luft voraus (wenn knapp)
    this.drawWarnings(F);
    ctx.restore(); // Welt
    ctx.restore(); // Erschütterung

    // 13) Bühnen-Ebene: gesammelte Produkte fliegen ins HUD, Vignette, Treffer-/Luftnot-Tönung
    F.flyers.draw(ctx);
    if (this.vig) {
      ctx.globalAlpha = L.vignette;
      ctx.drawImage(this.vig, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (fx.flash > 0) {
      const v = fx.flashKind === "hit" ? this.hitVig : this.deepVig;
      if (v) {
        ctx.globalAlpha = Math.min(1, fx.flash / 0.45) * (fx.flashKind === "hit" ? 0.9 : 0.68);
        ctx.drawImage(v, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }
    if (this.deepVig && F.started && !s.over && s.air < AIR_LOW) {
      ctx.globalAlpha =
        (reduce ? 0.45 : 0.35 + 0.25 * Math.sin(tt * 5)) * (1 - s.air / AIR_LOW) * 0.75;
      ctx.drawImage(this.deepVig, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  private drawObject(o: Obj, reduce: boolean, night: number) {
    const { ctx } = this;
    const T = ASSETS.tauchgang;
    const by = bob(o);
    if (o.kind === "product") {
      const cx = o.x + o.w / 2,
        cy = o.y + by + o.h / 2;
      const pulse = 1 + 0.1 * Math.sin(o.phase * 1.4);
      ctx.globalAlpha = (0.8 + 0.2 * Math.sin(o.phase * 1.4)) * (1 + night * 0.15);
      drawAsset(ctx, T.glow, cx - 54 * pulse, cy - 54 * pulse, 108 * pulse, 108 * pulse, "ellipse");
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(cx, cy);
      if (!reduce) ctx.rotate(Math.sin(o.phase * 0.9) * 0.07);
      drawAsset(ctx, o.asset, -o.w / 2, -o.h / 2, o.w, o.h, "shirt");
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < 2; k++) {
        const ang = (reduce ? 0.8 : o.phase * 1.2) + k * Math.PI;
        const tw = 0.5 + 0.5 * Math.sin(o.phase * 3 + k * 2);
        ctx.globalAlpha = tw;
        drawGlint(
          ctx,
          cx + Math.cos(ang) * o.w * 0.62,
          cy + Math.sin(ang) * o.h * 0.5,
          2 + tw * 1.5,
          OCEAN.spark,
        );
      }
      ctx.restore();
    } else if (o.kind === "heart") {
      const cx = o.x + o.w / 2,
        cy = o.y + by + o.h / 2;
      const pulse = reduce ? 1 : 1 + 0.06 * Math.sin(o.phase * 2);
      const g = glowSprite(OCEAN.heart);
      if (g) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.35 + 0.15 * Math.sin(o.phase * 2) + night * 0.15;
        ctx.drawImage(g, cx - o.w * 0.9, cy - o.h * 0.9, o.w * 1.8, o.h * 1.8);
        ctx.restore();
      }
      drawAsset(
        ctx,
        o.asset,
        cx - (o.w * pulse) / 2,
        cy - (o.h * pulse) / 2,
        o.w * pulse,
        o.h * pulse,
        "ellipse",
      );
      if (!getImage(o.asset)) {
        ctx.fillStyle = "#e2445c";
        ctx.font = "bold 26px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("♥", o.x + o.w / 2, o.y + by + 33);
      }
    } else if (o.kind === "shark") {
      const y = o.y + by;
      const img = getImage(o.asset);
      const silhouette = img && tinted(img, o.asset.src, o.w, o.h, OCEAN.shadow);
      if (silhouette) {
        ctx.globalAlpha = 0.28;
        ctx.drawImage(silhouette, o.x + 5, y + 10, o.w, o.h);
        ctx.globalAlpha = 1;
      }
      drawAsset(ctx, o.asset, o.x, y, o.w, o.h, "shark");
    } else {
      drawAsset(ctx, o.asset, o.x, o.y, o.w, o.h, "rock");
    }
  }

  private drawWhale(F: Frame) {
    const { ctx } = this;
    const { s, fx, reduce, quality: Q } = F;
    const img = getImage(ASSETS.common.wal);
    const angle = whaleAngle(s.vy);
    const recoil = fx.recoil > 0 ? Math.sin((fx.recoil / 0.35) * Math.PI) : 0;
    const overTilt = s.over ? Math.min(0.55, s.overT * 0.5) : 0;
    // Gleiche Neigung für Schatten und Körper: Rückstoss (nicht bei reduzierter Bewegung) plus Kippen am Spielende.
    const tilt = (reduce ? 0 : recoil * 0.2) + overTilt;
    const dx = reduce ? 0 : -recoil * 7;
    const shadow = img && tinted(img, "wal", WW, WH, OCEAN.shadow);
    if (shadow) {
      ctx.save();
      ctx.translate(WX + 6 + dx, s.y + 11);
      ctx.rotate(angle + tilt);
      ctx.globalAlpha = 0.2;
      ctx.drawImage(shadow, -WW / 2, -WH / 2, WW, WH);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(WX + dx, s.y);
    ctx.rotate(angle + tilt);
    const swim = reduce ? 0 : Math.sin(fx.swim) * 0.014;
    const squash = fx.squash > 0 ? Math.sin((fx.squash / 0.35) * Math.PI) : 0;
    const gulp = fx.gulp > 0 ? Math.sin((fx.gulp / 0.25) * Math.PI) : 0;
    const joy = fx.joy > 0 && !reduce ? Math.sin((1 - fx.joy) * Math.PI * 3) * fx.joy : 0;
    const sx = 1 + swim + 0.04 * squash + 0.05 * gulp + 0.06 * joy;
    const sy = 1 - swim - 0.05 * squash + 0.03 * gulp + 0.06 * joy;
    ctx.scale(sx, sy);
    let alpha = s.invuln > 0 && !s.over ? 0.45 + 0.55 * Math.abs(Math.cos(s.invuln * 7)) : 1;
    if (s.over) alpha = Math.max(0.55, 1 - s.overT * 0.35);
    ctx.globalAlpha = alpha;
    // Schwanzflosse: senkrechte Streifen, Ausschlag wächst zur Flosse hin (Kopf und Mütze bleiben ruhig).
    const strips = reduce || !img ? 1 : Q === 0 ? 18 : Q === 1 ? 10 : 1;
    if (strips > 1 && img) {
      const iw = img.naturalWidth,
        ih = img.naturalHeight;
      const amp = (s.hold ? 4.6 : 3.2) * (1 + fx.dodge * 1.6) * (s.over ? 0.3 : 1);
      for (let i = 0; i < strips; i++) {
        const u = (i + 0.5) / strips;
        const tail = Math.max(0, (0.58 - u) / 0.58) ** 1.5;
        const off = amp * Math.sin(fx.swim - u * 2.2) * tail;
        const sx0 = (i * iw) / strips;
        const dx0 = -WW / 2 + (i * WW) / strips;
        ctx.drawImage(img, sx0, 0, iw / strips + 1, ih, dx0, -WH / 2 + off, WW / strips + 0.6, WH);
      }
    } else drawAsset(ctx, ASSETS.common.wal, -WW / 2, -WH / 2, WW, WH, "whale");
    if (fx.flash > 0 && img) {
      const flash = tinted(img, "wal", WW, WH, fx.flashKind === "hit" ? OCEAN.hit : OCEAN.light);
      if (flash) {
        ctx.globalAlpha = alpha * Math.max(0, (fx.flash - 0.25) / 0.2) * 0.55;
        ctx.drawImage(flash, -WW / 2, -WH / 2, WW, WH);
      }
    }
    if (s.over && img) {
      const gray = tinted(img, "wal", WW, WH, "#3a4a5c");
      if (gray) {
        ctx.globalAlpha = Math.min(0.35, s.overT * 0.3);
        ctx.drawImage(gray, -WW / 2, -WH / 2, WW, WH);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawWarnings(F: Frame) {
    const { ctx } = this;
    const { s, reduce } = F;
    if (s.over) return;
    const edge = W - 16;
    const tt = s.t + s.t0;
    // Hai im Anmarsch: pulsierender Pfeil am rechten Rand auf seiner Höhe
    for (const o of s.objs) {
      if (o.kind !== "shark" || o.x <= W - 4) continue;
      const cy = o.y + o.h / 2 + bob(o);
      const near = clamp01(1 - (o.x - W) / 260);
      const pulse = reduce ? 0.7 : 0.55 + 0.45 * Math.sin(tt * 14);
      ctx.save();
      ctx.globalAlpha = (0.35 + 0.65 * near) * pulse;
      ctx.fillStyle = "rgba(255,60,80,0.9)";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(edge + 8, cy - 13);
      ctx.lineTo(edge - 8, cy);
      ctx.lineTo(edge + 8, cy + 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // Luft voraus: wenn knapp und keine Lücke im Bild vor dem Wal
    if (F.started && s.air < 0.5) {
      const ahead = gapsOf(s).find((g) => g.x1 > WX + WW / 2);
      if (ahead && ahead.x0 > W - 20) {
        const pulse = reduce ? 0.8 : 0.6 + 0.4 * Math.sin(tt * 6);
        const cy = SURF + 34;
        const g = glowSprite("#c8f6ff");
        ctx.save();
        ctx.globalAlpha = pulse * clamp01((0.5 - s.air) * 4);
        if (g) {
          ctx.globalCompositeOperation = "lighter";
          ctx.drawImage(g, edge - 26, cy - 26, 52, 52);
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(edge - 6, cy - 9);
        ctx.lineTo(edge + 4, cy);
        ctx.lineTo(edge - 6, cy + 9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(edge - 16, cy, 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}
