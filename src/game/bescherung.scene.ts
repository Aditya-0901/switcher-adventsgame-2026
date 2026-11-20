/**
 * Bescherung «Schlittenfahrt» – Zeichnen (vom Auftraggeber freigegebene Richtung, 16.11.2026):
 * Nachthimmel mit Mondsichel und funkelnden Sternen, verschneite Weihnachtshäuser, Strasse mit weissen Markierungen,
 * schwebender Schlitten mit Rentieren, Weihnachtsmann und dem Switcher-Wal mit Mütze, der die Geschenke nach hinten wirft.
 *
 * Liest nur den Spielstand (bescherung.core.ts) und trifft keine Spielentscheidungen. Leistung wie in den anderen Spielen:
 * alles Statische liegt einmal als Bitmap vor (Häuser, Kamine, Strasse, Hügel, Schlitten, Rentier-Galopp, Mond),
 * pro Frame nur Bilder und wenige kleine Formen; drei Qualitätsstufen (0 = voll … 2 = sparsam) und reduzierte Bewegung.
 */
import { ASSETS, drawAsset } from "@/game/assets";
import type { WorldView } from "@/game/viewport";
import { aimShare, gullBob, gullFrame, houseSpeed, windAllowed } from "@/game/bescherung.config";
import {
  GIFT_H,
  GIFT_W,
  LAUNCH,
  MAX_DRAG,
  W,
  aimPath,
  chimney,
  houseRect,
  launchVel,
  seededRng,
  validThrow,
  type BState,
  type Drag,
  type Gift,
  type House,
  type Rng,
} from "@/game/bescherung.core";
import {
  BANK_TOP,
  HILL_PERIOD,
  HOUSE_PAD,
  ROAD_H,
  ROAD_PERIOD,
  ROAD_TOP,
  STYLE_ORDER,
  houseSize,
  houseWindows,
  paintBank,
  paintChimney,
  paintHills,
  paintHouse,
  paintRoad,
  roofEdge,
  sparkle,
} from "@/game/bescherung.village";
import { paintReindeer, paintReins, paintSanta, paintSleigh } from "@/game/bescherung.sleigh";

const B = ASSETS.bescherung;
type Ctx = CanvasRenderingContext2D;
export type Quality = 0 | 1 | 2;
export type SceneFrame = {
  s: BState;
  L: WorldView;
  H: number;
  quality: Quality;
  reduce: boolean;
  /** Laufender Zug (Maus/Finger) oder Tastatur-Zielen; null = keine Vorschau. */
  aim: Drag | null;
};
type Off = { c: HTMLCanvasElement; w: number; h: number; ox: number; oy: number };

/** Bitmaps werden mit 2× Auflösung abgelegt (Bühne ≤ 2 dpr, Welt ≤ 1:1). */
const CACHE_SCALE = 2;
const TAU = Math.PI * 2;
const LIGHTS = ["#ff6b6b", "#ffd166", "#7bdff2", "#b5f48c"] as const;
const MOON = { x: 304, y: 220 } as const;
const WHALE = { x: 140, y: 652 } as const;
const SANTA = { x: 232, y: 640 } as const;
const DEER = [
  { x: 268, y: 652, lead: true },
  { x: 330, y: 640, lead: false },
] as const;

/** Vorgezeichnete Ebene; ohne 2D-Canvas (Testumgebung) null → direkt zeichnen. */
function offscreen(
  w: number,
  h: number,
  ox: number,
  oy: number,
  paint: (g: Ctx) => void,
): Off | null {
  if (typeof document === "undefined" || typeof CanvasRenderingContext2D === "undefined")
    return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * CACHE_SCALE));
  c.height = Math.max(1, Math.round(h * CACHE_SCALE));
  const g = c.getContext("2d");
  if (!g || typeof g.setTransform !== "function") return null;
  g.setTransform(CACHE_SCALE, 0, 0, CACHE_SCALE, 0, 0);
  g.translate(ox, oy);
  paint(g);
  return { c, w, h, ox, oy };
}
/** Bitmap an der Stelle zeichnen, an der `paint` mit Ursprung (x, y) gezeichnet hätte. */
function blit(ctx: Ctx, o: Off | null, x: number, y: number, paint: (g: Ctx) => void) {
  if (o) ctx.drawImage(o.c, x - o.ox, y - o.oy, o.w, o.h);
  else {
    ctx.save();
    ctx.translate(x, y);
    paint(ctx);
    ctx.restore();
  }
}
const radial = (r: number, rgb: string, a: number) =>
  offscreen(r * 2, r * 2, r, r, (g) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, `rgba(${rgb},${a})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(-r, -r, r * 2, r * 2);
  });

type Flake = { x: number; y: number; r: number; vy: number; ph: number };
type Star = { x: number; y: number; r: number; p: number; big: boolean };
type Burst = { x: number; y: number; k: number; gold: boolean };
type Trail = { xs: Float32Array; ys: Float32Array; n: number };
const TRAIL = 8;

export class BescherungScene {
  /** Deko-Zeit (läuft auch vor dem Start; bei reduzierter Bewegung steht sie). */
  t = 0;
  private deco: Rng;
  private flakes: Flake[] = [];
  private stars: Star[] = [];
  private bursts: Burst[] = [];
  private toss = 0;
  private style = new WeakMap<House, number>();
  private styleN = 0;
  private trails = new WeakMap<Gift, Trail>();
  private cache = new Map<string, Off | null>();
  private skyH = 0;
  private sky: CanvasGradient | null = null;

  constructor(H: number, seed = 0x9e3779b9) {
    this.deco = seededRng(seed);
    const d = (a: number, b: number) => a + this.deco() * (b - a);
    for (let i = 0; i < 50; i++)
      this.flakes.push({ x: d(0, W), y: d(0, H), r: d(4, 11), vy: d(18, 40), ph: d(0, 6) });
    for (let i = 0; i < 70; i++)
      this.stars.push({ x: d(0, W), y: d(0, 0.6), r: d(0.6, 1.7), p: d(0, TAU), big: i % 9 === 0 });
  }

  /** Wurf: Wal holt aus. */
  onThrow() {
    this.toss = 0.4;
  }
  /** Bescherung: Funkenkranz über dem Kamin (Welt-Koordinaten der Kaminmitte). */
  onDelivered(x: number, y: number, gold: boolean) {
    this.bursts.push({ x, y, k: 0, gold });
  }

  private get<K extends string>(key: K, make: () => Off | null) {
    let o = this.cache.get(key);
    if (o === undefined) this.cache.set(key, (o = make()));
    return o;
  }
  private styleOf(h: House) {
    let st = this.style.get(h);
    if (st === undefined)
      this.style.set(h, (st = STYLE_ORDER[this.styleN++ % STYLE_ORDER.length]!));
    return st;
  }

  /** Deko weiterführen; `running` = Runde läuft (Spuren, Funken, Ausholen). */
  update(dt: number, s: BState, H: number, running: boolean, reduce: boolean) {
    if (!reduce) this.t += dt;
    if (!reduce)
      for (const f of this.flakes) {
        f.y += f.vy * dt;
        f.x += (Math.sin(this.t + f.ph) * 8 + (running ? s.wind * 0.4 : 0)) * dt;
        if (f.y > H) {
          f.y = -10;
          f.x = this.deco() * (W + 40) - 20;
        }
        if (f.x < -20) f.x = W + 10;
        else if (f.x > W + 20) f.x = -10;
      }
    if (!running) return;
    this.toss = Math.max(0, this.toss - dt);
    const dx = houseSpeed(s.t) * dt;
    let j = 0;
    for (const b of this.bursts) {
      b.k += dt / 0.7;
      b.x -= dx;
      if (b.k < 1) this.bursts[j++] = b;
    }
    this.bursts.length = j;
    for (const g of s.gifts) {
      let tr = this.trails.get(g);
      if (!tr)
        this.trails.set(
          g,
          (tr = { xs: new Float32Array(TRAIL), ys: new Float32Array(TRAIL), n: 0 }),
        );
      tr.xs.copyWithin(1, 0, TRAIL - 1);
      tr.ys.copyWithin(1, 0, TRAIL - 1);
      tr.xs[0] = g.x;
      tr.ys[0] = g.y;
      tr.n = Math.min(TRAIL, tr.n + 1);
    }
  }

  draw(ctx: Ctx, F: SceneFrame) {
    const { s, L, H, quality: Q, reduce } = F;
    const t = this.t;
    // ---------- Himmel (Bühnen-Koordinaten) ----------
    if (this.skyH !== H || !this.sky) {
      this.skyH = H;
      this.sky = ctx.createLinearGradient(0, 0, 0, H * 0.72);
      this.sky.addColorStop(0, "#081030");
      this.sky.addColorStop(0.6, "#152660");
      this.sky.addColorStop(1, "#2c3f7c");
    }
    ctx.fillStyle = this.sky;
    ctx.fillRect(0, 0, W, H);
    const nStars = Q === 0 ? 70 : Q === 1 ? 48 : 30;
    ctx.fillStyle = "#fff";
    for (let i = 0; i < nStars; i++) {
      const st = this.stars[i]!;
      const a =
        reduce || Q === 2 ? 0.8 : 0.35 + 0.65 * Math.abs(Math.sin(t * (st.big ? 1.1 : 1.7) + st.p));
      ctx.globalAlpha = a;
      if (st.big) sparkle(ctx, st.x, st.y * H, 3.5 + a * 2, "#fffbe6");
      else ctx.fillRect(st.x - st.r / 2, st.y * H - st.r / 2, st.r, st.r);
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(L.ox, L.oy);
    ctx.scale(L.k, L.k);
    const left = L.left,
      span = W - left;
    // weich ausblenden links ausserhalb der Referenzbreite (wie bisher)
    const fade = (x: number) => (left < -60 ? Math.min(1, Math.max(0, (x + 60) / 50)) : 1);

    // ---------- Mondsichel ----------
    blit(
      ctx,
      this.get("halo", () => radial(120, "255,240,190", 0.35)),
      MOON.x,
      MOON.y,
      (g) => {
        g.fillStyle = "rgba(255,240,190,0.12)";
        g.beginPath();
        g.arc(0, 0, 100, 0, TAU);
        g.fill();
      },
    );
    blit(
      ctx,
      this.get("moon", () => offscreen(64, 64, 32, 32, (g) => paintCrescent(g, true))),
      MOON.x,
      MOON.y,
      (g) => paintCrescent(g, false),
    );

    // ---------- Hügel und ferne Dorflichter ----------
    const hills = (key: string, col: string, amp: number, waves: number, y: number, f: number) => {
      const o = this.get(key, () =>
        offscreen(HILL_PERIOD, 150, 0, 0, (g) => paintHills(g, col, amp, waves, 150)),
      );
      const off = (((s.scroll * f + left) % HILL_PERIOD) + HILL_PERIOD) % HILL_PERIOD;
      for (let x = left - off; x < W; x += HILL_PERIOD)
        blit(ctx, o, x, y, (g) => paintHills(g, col, amp, waves, 150));
    };
    hills("hillFar", "#22346a", 40, 3, 420, 0.15);
    hills("hillNear", "#1c2b58", 30, 5, 470, 0.3);
    for (let i = 0; i < 14; i++) {
      const x = ((((i * 61 - s.scroll * 0.3) % 860) + 860) % 860) - 200;
      if (x < left || x > W) continue;
      ctx.fillStyle = `rgba(255,205,120,${reduce ? 0.7 : 0.5 + 0.4 * Math.sin(t * 2 + i)})`;
      ctx.fillRect(x, 520 + (i % 3) * 7, 2.2, 2.2);
    }
    // hinterer Schneerand, auf dem die Häuser stehen
    ctx.fillStyle = "#e9eef7";
    ctx.fillRect(left, 556, span, 50);
    ctx.fillStyle = "#d4dcea";
    ctx.fillRect(left, 592, span, 14);

    // ---------- Häuser ----------
    const glow = this.get("winGlow", () => radial(26, "255,200,100", 0.75));
    const goldGlow = this.get("goldGlow", () => radial(48, "255,225,90", 0.75));
    for (const h of s.houses) this.drawHouse(ctx, s, h, Q, reduce, fade, glow, goldGlow, left);
    for (const p of s.puffs) {
      const k = p.t / 0.6;
      ctx.globalAlpha = (1 - k) * (p.spark ? 1 : 0.7);
      ctx.fillStyle = p.spark ? "#ffd27a" : "#e8ecf2";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.spark ? 2.2 : 5 + 9 * k, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const b of this.bursts) {
      const n = Q === 2 ? 6 : 10,
        d = 10 + b.k * 46;
      ctx.globalAlpha = 1 - b.k;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        sparkle(
          ctx,
          b.x + Math.cos(a) * d,
          b.y - 8 + Math.sin(a) * d * 0.7,
          5 * (1 - b.k) + 1.5,
          i % 2 ? (b.gold ? "#ffe37a" : "#ffd34d") : "#fff",
        );
      }
      ctx.fillStyle = "#fff";
      ctx.globalAlpha = 0.55 * (1 - b.k);
      ctx.beginPath();
      ctx.arc(b.x, b.y - 4, 8 + 26 * b.k, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ---------- Strasse mit Markierungen, vorderer Schneerand, Zaun ----------
    const road = this.get("road", () => offscreen(ROAD_PERIOD, ROAD_H, 0, 0, paintRoad));
    const bank = this.get("bank", () => offscreen(ROAD_PERIOD, 40, 0, 0, paintBank));
    const roff = (((s.scroll + left) % ROAD_PERIOD) + ROAD_PERIOD) % ROAD_PERIOD;
    for (let x = left - roff; x < W; x += ROAD_PERIOD) {
      blit(ctx, road, x, ROAD_TOP, paintRoad);
      blit(ctx, bank, x, BANK_TOP, paintBank);
    }
    ctx.fillStyle = "#eef3fa";
    ctx.fillRect(left, BANK_TOP + 39, span, Math.max(0, L.bottom - BANK_TOP - 39));
    ctx.fillStyle = "rgba(110,90,70,0.85)";
    ctx.fillRect(left, 764, span, 3);
    for (let x = left - ((((s.scroll * 1.15 + left) % 96) + 96) % 96); x < W; x += 96) {
      ctx.fillStyle = "#6b4a32";
      ctx.fillRect(x, 752, 6, 34);
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - 2, 749, 10, 4);
    }

    // ---------- Wind ----------
    if (s.wind !== 0 && windAllowed(s.t) && !reduce) {
      const n = Q === 2 ? 4 : 8,
        dir = Math.sign(s.wind);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < n; i++) {
        const y = 300 + i * 34,
          k = (t * 0.9 + i * 0.37) % 1,
          x = dir > 0 ? left - 60 + k * (span + 120) : W + 60 - k * (span + 120);
        ctx.strokeStyle = `rgba(220,235,255,${0.3 * Math.sin(k * Math.PI)})`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 30 * dir, y - 6, x + 64 * dir, y);
        ctx.stroke();
      }
    }

    // ---------- Schlitten: Rentiere vorn, Weihnachtsmann, Wal hinten ----------
    const bob = reduce ? 0 : Math.sin(t * 2) * 5;
    ctx.fillStyle = "rgba(10,14,30,0.35)";
    ctx.beginPath();
    ctx.ellipse(225, 724, 150 - bob * 2, 9, 0, 0, TAU);
    ctx.fill();
    if (!reduce && Q < 2) {
      const n = Q === 0 ? 22 : 11;
      for (let i = 0; i < n; i++) {
        const k = (((i * 0.618 + t * 0.8) % 1) + 1) % 1;
        ctx.fillStyle = `rgba(255,226,140,${0.8 * (1 - k)})`;
        ctx.fillRect(120 - k * 120, 700 + bob + ((i * 7) % 12) - 6 + k * 10, 2.4 - k, 2.4 - k);
      }
    }
    ctx.save();
    ctx.translate(0, bob);
    const frame = reduce ? 0 : Math.floor(t * 5) % 4;
    for (const dr of [DEER[1], DEER[0]]) {
      const run = [0, 1, 0, -1][frame]!;
      const o = this.get(`deer${dr.lead ? 1 : 0}${frame}`, () =>
        offscreen(98, 82, 42, 48, (g) => paintReindeer(g, run, dr.lead)),
      );
      blit(ctx, o, dr.x, dr.y, (g) => paintReindeer(g, run, dr.lead));
    }
    const sleighPaint = (g: Ctx) => {
      paintReins(g);
      paintSleigh(g);
    };
    blit(
      ctx,
      this.get("sleigh", () => offscreen(260, 104, -80, -608, sleighPaint)),
      0,
      0,
      sleighPaint,
    );
    // Wal: holt beim Ziehen aus, wirft beim Loslassen nach hinten
    const aimV = F.aim ? launchVel(F.aim) : null;
    const pull = aimV ? Math.min(1, aimV.len / MAX_DRAG) : 0;
    const tossK = this.toss > 0 ? Math.sin((1 - this.toss / 0.4) * Math.PI) : 0;
    ctx.save();
    ctx.translate(WHALE.x, WHALE.y);
    ctx.rotate(-0.08 - pull * 0.14 - tossK * 0.22 + (reduce ? 0 : Math.sin(t * 2.2) * 0.02));
    drawAsset(ctx, ASSETS.common.wal, -55, -46, 110, 67, "whale");
    ctx.restore();
    blit(
      ctx,
      this.get("santa", () => offscreen(64, 84, 26, 52, paintSanta)),
      SANTA.x,
      SANTA.y,
      paintSanta,
    );
    ctx.restore();

    // ---------- Möwen ----------
    for (const gu of s.gulls) {
      const a = B.moewen[gullFrame(s.t)];
      if (!a) continue;
      ctx.save();
      ctx.globalAlpha = fade(gu.x);
      ctx.translate(gu.x + (gu.vx < 0 ? 80 : 0), gu.y + gullBob(s.t));
      if (gu.vx < 0) ctx.scale(-1, 1);
      drawAsset(ctx, a, 0, 0, 80, 48, "ellipse");
      ctx.restore();
    }

    // ---------- Geschenke mit Funkenspur ----------
    for (const g of s.gifts) {
      const tr = Q < 2 && !reduce ? this.trails.get(g) : undefined;
      if (tr && !g.inert)
        for (let i = 1; i < tr.n; i++) {
          ctx.fillStyle = `rgba(255,226,120,${0.5 - i * 0.055})`;
          const r = 3 - i * 0.25;
          ctx.fillRect(tr.xs[i]! - r, tr.ys[i]! - r, r * 2, r * 2);
        }
      ctx.save();
      ctx.globalAlpha = fade(g.x);
      ctx.translate(g.x, g.y);
      ctx.rotate(-g.rot * 1.5);
      drawAsset(ctx, B.geschenk, -GIFT_W / 2, -GIFT_H / 2, GIFT_W, GIFT_H);
      ctx.restore();
    }

    // ---------- Zug: Geschenk wird gespannt, Vorschau nur solange gezogen wird ----------
    if (F.aim && aimV && !s.over) this.drawStretch(ctx, s, aimV, pull, Q);

    ctx.restore();

    // ---------- Schnee (Bühnen-Koordinaten) ----------
    const nFlakes = Q === 0 ? 50 : Q === 1 ? 32 : 16;
    for (let i = 0; i < nFlakes; i++) {
      const f = this.flakes[i]!;
      drawAsset(ctx, B.schneeflocke, f.x, f.y, f.r, f.r, "ellipse");
    }
  }

  private drawHouse(
    ctx: Ctx,
    s: BState,
    h: House,
    Q: Quality,
    reduce: boolean,
    fade: (x: number) => number,
    glow: Off | null,
    goldGlow: Off | null,
    left: number,
  ) {
    const r = houseRect(s.geo, h),
      c = chimney(s.geo, h);
    if (r.x > W + 10 || r.x + r.w + HOUSE_PAD.r < left - 10) return;
    const style = this.styleOf(h);
    const t = this.t;
    ctx.save();
    // Häuser verschwinden logisch bei x < −20 (wie auf 844); links davon sichtbar → vorher ausblenden
    if (left < -20) ctx.globalAlpha = Math.min(1, Math.max(0, (r.x + r.w + 20) / 60));
    const alpha = ctx.globalAlpha;
    if (h.gold) {
      ctx.globalAlpha = alpha * (reduce ? 0.8 : 0.6 + 0.3 * Math.sin(t * 4));
      blit(ctx, goldGlow, c.x + 13, c.y + 2, () => {});
      ctx.globalAlpha = alpha;
    }
    const chim = (g: Ctx) => paintChimney(g, h.gold);
    blit(
      ctx,
      this.get(h.gold ? "chimGold" : "chim", () => offscreen(34, 52, 4, 5, chim)),
      c.x,
      c.y,
      chim,
    );
    const { w: hw, h: hh } = houseSize(h.v);
    const hp = (g: Ctx) => paintHouse(g, h.v, style);
    blit(
      ctx,
      this.get(`house${h.v}-${style}`, () =>
        offscreen(
          hw + HOUSE_PAD.l + HOUSE_PAD.r,
          hh + HOUSE_PAD.t + HOUSE_PAD.b,
          HOUSE_PAD.l,
          HOUSE_PAD.t,
          hp,
        ),
      ),
      r.x,
      r.y,
      hp,
    );
    if (h.gold && !h.delivered && !reduce && Q < 2)
      for (let i = 0; i < 5; i++) {
        const a = t * 1.6 + i * 1.26;
        sparkle(ctx, c.x + 13 + Math.cos(a) * 30, c.y + Math.sin(a) * 12, 4, "#ffe37a");
      }
    if (h.delivered) {
      const flash = h.hitT !== undefined && h.hitT < 0.3 ? 1 - h.hitT / 0.3 : 0;
      for (const win of houseWindows(h.v)) {
        ctx.globalAlpha = alpha * (0.85 + 0.15 * flash);
        blit(ctx, glow, r.x + win.x + win.w / 2, r.y + win.y + win.h / 2, () => {});
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#ffd27a";
        ctx.fillRect(r.x + win.x, r.y + win.y, win.w / 2 - 1, win.h / 2 - 1);
        ctx.fillRect(r.x + win.x + win.w / 2 + 1, r.y + win.y, win.w / 2 - 1, win.h / 2 - 1);
        ctx.fillRect(r.x + win.x, r.y + win.y + win.h / 2 + 1, win.w / 2 - 1, win.h / 2 - 1);
        ctx.fillRect(
          r.x + win.x + win.w / 2 + 1,
          r.y + win.y + win.h / 2 + 1,
          win.w / 2 - 1,
          win.h / 2 - 1,
        );
      }
      for (let i = 0; i < 9; i++) {
        const p = roofEdge(h.v, i / 8);
        ctx.globalAlpha = alpha * (reduce || Q === 2 ? 0.9 : 0.7 + 0.3 * Math.sin(t * 4 + i));
        ctx.fillStyle = LIGHTS[i % 4]!;
        ctx.fillRect(r.x + p.x - 2.2, r.y + p.y - 2.2, 4.4, 4.4);
      }
      ctx.globalAlpha = alpha;
      if (Q < 2) {
        const nSmoke = reduce ? 2 : 4;
        for (let i = 0; i < nSmoke; i++) {
          const k = reduce ? (i + 0.5) / nSmoke : (t * 0.45 + i / 4) % 1;
          ctx.fillStyle = `rgba(230,236,245,${0.4 * (1 - k) * alpha})`;
          ctx.beginPath();
          ctx.arc(c.x + 13 + Math.sin(k * 5 + i) * 6 - k * 10, c.y - 6 - k * 46, 5 + k * 9, 0, TAU);
          ctx.fill();
        }
      }
      sparkle(ctx, r.x + r.w / 2, r.y - 12 + (reduce ? 0 : Math.sin(t * 2) * 2), 8, "#ffd34d");
      if (h.hitT !== undefined && h.hitT < 0.8) {
        const k = h.hitT / 0.8;
        ctx.globalAlpha = alpha * (1 - k);
        sparkle(ctx, c.x + 13, c.y - 10 - 70 * k, 9 + 3 * Math.sin(k * Math.PI), "#ffed00");
      }
    }
    ctx.restore();
  }

  /** Gespanntes Geschenk am Wurfpunkt, Kraftring und – nur bei gültigem Zug – die exakte Flugbahn. */
  private drawStretch(
    ctx: Ctx,
    s: BState,
    v: { vx: number; vy: number; len: number },
    pull: number,
    Q: Quality,
  ) {
    const ok = validThrow(v);
    const n = Math.hypot(v.vx, v.vy) || 1;
    const ux = v.vx / n,
      uy = v.vy / n;
    if (ok) {
      const pearl = Q < 2 ? this.get("pearl", () => radial(7, "255,250,235", 0.95)) : null;
      const path = aimPath(v.vx, v.vy, s.wind, aimShare(s.t, s.throws, s.fourthThrowAt));
      for (let i = 1; i < path.length; i++) {
        const p = path[i]!,
          f = Math.max(0.45, 1 - i / 110);
        if (pearl) {
          ctx.globalAlpha = 0.95 * f;
          const r = 5 * f + 2;
          ctx.drawImage(pearl.c, p.x - r, p.y - r, r * 2, r * 2);
        } else {
          ctx.globalAlpha = 0.85 * f;
          ctx.fillStyle = "#fff";
          ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
        }
      }
      ctx.globalAlpha = 1;
    }
    // Kraftring um den Wurfpunkt
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.arc(LAUNCH.x, LAUNCH.y, 24, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = ok ? (pull > 0.85 ? "#ff8a5c" : "#ffd34d") : "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.arc(LAUNCH.x, LAUNCH.y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.04, pull));
    ctx.stroke();
    // Geschenk wird gegen die Wurfrichtung zurückgezogen (Ausholen) und leicht gestreckt
    const back = ok ? pull * 12 : 0;
    const gx = LAUNCH.x - ux * back,
      gy = LAUNCH.y - uy * back;
    ctx.strokeStyle = "rgba(200,50,62,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(LAUNCH.x - uy * 9, LAUNCH.y + ux * 9);
    ctx.lineTo(gx, gy);
    ctx.lineTo(LAUNCH.x + uy * 9, LAUNCH.y - ux * 9);
    ctx.stroke();
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
    ctx.scale(1 - pull * 0.12, 1 + pull * 0.18);
    drawAsset(ctx, B.geschenk, -GIFT_W / 2, -GIFT_H / 2, GIFT_W, GIFT_H);
    ctx.restore();
  }
}

/**
 * Mondsichel (Ursprung = Mitte, Radius 30): Scheibe, aus der eine versetzte Scheibe ausgestanzt wird – nur in der eigenen
 * Bitmap (sonst würde der Himmel mit ausgestanzt); ohne Bitmap (Testumgebung) einfach die Scheibe.
 */
function paintCrescent(g: Ctx, own: boolean) {
  const grad = g.createLinearGradient(-30, -30, 10, 30);
  grad.addColorStop(0, "#fffbea");
  grad.addColorStop(1, "#f3dc9c");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, 30, 0, TAU);
  g.fill();
  if (!own) return;
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.arc(14, -9, 27, 0, TAU);
  g.fill();
  g.globalCompositeOperation = "source-over";
}
