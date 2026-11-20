/**
 * Tauchgang – Bot, der das echte Regelwerk (tauchgang.core.ts) spielt: für Balancing, Langzeit- und Fairness-Tests.
 * Kollision mit einfachen Formen statt PNG-Alphas (läuft ohne Browser); die echten Masken prüft der Browser-Test.
 * LEGACY_RULES bildet die bisherigen Kurven nach (Stufen alle 15 s, Lücken bis 100 px, unbegrenzte Felsen/Haie),
 * damit derselbe Bot alt und neu vergleichen kann.
 */
import type { Mask } from "@/game/collision";
import {
  FLOE_H,
  FLOE_TOP,
  FLOOR,
  RULES,
  SURF,
  WH,
  WHALE,
  WW,
  WX,
  type Rules,
} from "@/game/tauchgang.config";
import {
  createState,
  gapsOf,
  stepGame,
  zoneOf,
  type Env,
  type HitWhy,
  type Masks,
  type Obj,
  type State,
} from "@/game/tauchgang.core";

// ---------- Formen statt Bild-Alphas ----------
const shape = (w: number, h: number, inside: (u: number, v: number) => boolean): Mask => {
  const mw = Math.max(1, Math.ceil(w / 4)),
    mh = Math.max(1, Math.ceil(h / 4));
  const bits = new Uint8Array(mw * mh);
  for (let y = 0; y < mh; y++)
    for (let x = 0; x < mw; x++) bits[y * mw + x] = inside((x + 0.5) / mw, (y + 0.5) / mh) ? 1 : 0;
  return { w: mw, h: mh, bits };
};
const memo = new Map<string, Mask>();
const cached = (k: string, f: () => Mask) => memo.get(k) ?? (memo.set(k, f()), memo.get(k)!);
const ellipse = (cx: number, cy: number, rx: number, ry: number) => (u: number, v: number) =>
  ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1;
export const SHAPE_MASKS: Masks = {
  // Wal: Körper-Ellipse plus Schwanzflosse links oben (wie die Grafik), Rand 4 px eingezogen.
  whale: () =>
    cached("whale", () =>
      shape(
        WW,
        WH,
        (u, v) => ellipse(0.6, 0.62, 0.36, 0.3)(u, v) || ellipse(0.2, 0.32, 0.18, 0.18)(u, v),
      ),
    ),
  // Eisscholle: oben volle Breite, darunter zur Unterkante schmaler werdend.
  floe: (w, h) =>
    cached(`floe|${w}|${h}`, () =>
      shape(w, h, (u, v) =>
        v < 0.35
          ? u > 0.02 && u < 0.98
          : Math.abs(u - 0.5) < 0.48 - 0.16 * ((v - 0.35) / 0.65) ** 1.4,
      ),
    ),
  obj: (o: Obj) =>
    cached(`${o.kind}|${Math.round(o.w)}|${Math.round(o.h)}`, () =>
      o.kind === "rock"
        ? shape(
            o.w,
            o.h,
            (u, v) => v > 0.12 && Math.abs(u - 0.5) < 0.5 * Math.min(1, (v - 0.05) * 1.25),
          )
        : o.kind === "shark"
          ? shape(
              o.w,
              o.h,
              (u, v) =>
                ellipse(0.48, 0.6, 0.44, 0.28)(u, v) ||
                (v < 0.4 && Math.abs(u - 0.58) < 0.06 * (v / 0.4) + 0.01),
            )
          : shape(o.w, o.h, () => true),
    ),
  solid: { w: 2, h: 2, bits: new Uint8Array([1, 1, 1, 1]) },
};

// ---------- Bisherige Kurven (vor dieser Überarbeitung, aus spiel.tauchgang.tsx übernommen) ----------
const lv = (t: number) => Math.floor(t / 15);
export const LEGACY_RULES: Rules = {
  scrollSpeed: (t) => Math.min(280, 120 * (1 + 0.13 * lv(t))),
  airSeconds: (t) => Math.max(9, 14 - lv(t) * 0.6),
  speedLevel: (t) => lv(t),
  gapWidth: (t, r) => {
    const gapMin = Math.max(100, 195 - lv(t) * 12);
    return gapMin + 50 * r;
  },
  floeWidth: (t, r) => Math.round(((160 + r * (100 + lv(t) * 20)) * 1.2) / 8) * 8,
  rockGap: (t, r) => (280 + 240 * r) / (1 + lv(t) * 0.15),
  rockScale: (t, r) => Math.round((0.8 + r * (0.3 + lv(t) * 0.08)) * 50) / 50,
  productGap: (r) => 170 + 150 * r,
  sharkInterval: (t, r) => (t < 25 ? 7 + 3 * r : (4 + 3 * r) / (1 + Math.max(0, lv(t) - 1) * 0.25)),
  sharkSpeed: (t, r) => (t < 25 ? 25 + 20 * r : 50 + r * (40 + lv(t) * 20)),
  sharkLead: () => 0,
  heartInterval: (r) => 18 + 10 * r,
  rockFreeSeconds: 8,
};

// ---------- Bot ----------
export type Skill = "avg" | "good" | "pro";
const SKILL: Record<
  Skill,
  { react: number; noise: number; look: number; slip: number; airPlan: number }
> = {
  avg: { react: 0.3, noise: 38, look: 0.85, slip: 0.08, airPlan: 0.34 },
  good: { react: 0.2, noise: 22, look: 1.15, slip: 0.035, airPlan: 0.42 },
  pro: { react: 0.12, noise: 10, look: 1.5, slip: 0.012, airPlan: 0.5 },
};
export const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 4294967296);
};
const FLOE_BOTTOM = FLOE_TOP + FLOE_H;
/** Tiefste Höhe direkt unter dem Eis, ohne es zu berühren. */
const UNDER_ICE = FLOE_BOTTOM + WH / 2 + 10;

/** Ziel-Höhe des Bots (Welt-y) aus dem sichtbaren Zustand. */
function decide(
  s: State,
  k: (typeof SKILL)[Skill],
  r: () => number,
  careless: boolean,
  airS: number,
) {
  const speed = Math.max(1, s.speed);
  const zone = zoneOf(s);
  let target = 470;
  // Noch in der Lücke, aber die nächste Scholle kommt: rechtzeitig abtauchen (Sinken braucht ≈ 0.6 s).
  const leaving = zone ? (zone.x1 - 10 - (WX + WW / 2)) / speed < 0.75 : false;
  if (leaving) target = UNDER_ICE + 30;
  else if (s.air < k.airPlan || s.air * airS < 2.2) {
    if (zone) target = SURF;
    else {
      const g = gapsOf(s).find((x) => x.x1 - 10 > WX + WW / 2);
      const tEnter = g ? (g.x0 + 10 - (WX - WW / 2)) / speed : 9;
      target = tEnter < 0.12 ? SURF : UNDER_ICE;
    }
  } else {
    const ahead = s.objs
      .filter(
        (o) =>
          o.kind !== "rock" &&
          o.kind !== "shark" &&
          !o.dead &&
          o.x + o.w > WX - 20 &&
          o.x < WX + speed * k.look * 1.6,
      )
      .sort((a, b) => a.x - b.x)[0];
    if (ahead && (ahead.kind === "product" || s.lives < 3)) target = ahead.y + ahead.h / 2;
    target = Math.max(target, zone ? WHALE.minY : UNDER_ICE);
  }
  if (!careless) {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const o of s.objs) {
        if ((o.kind !== "rock" && o.kind !== "shark") || o.hit) continue;
        const rel = speed - o.vx;
        const tArr = (o.x - (WX + WW / 2)) / rel;
        if (tArr > k.look || o.x + o.w < WX - WW / 2) continue;
        const lo = (o.kind === "rock" ? o.y + o.h * 0.1 : o.y) - WH / 2 - 14;
        const hi = o.kind === "rock" ? FLOOR + 99 : o.y + o.h + WH / 2 + 14;
        if (target > lo && target < hi) {
          const up = lo - 2,
            down = hi + 2;
          const canUp = up > (zone ? WHALE.minY : UNDER_ICE - 6);
          const canDown = down < WHALE.maxY;
          target =
            canUp && (!canDown || Math.abs(up - s.y) <= Math.abs(down - s.y))
              ? up
              : canDown
                ? down
                : target;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  // Ungenauigkeit beim Zielen – aber ein Mensch, der unter dem Eis wartet, sieht die Scholle und bleibt darunter.
  const n = Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  const aimed = target + n * k.noise;
  return target === SURF
    ? SURF
    : Math.min(WHALE.maxY, Math.max(zone && !leaving ? WHALE.minY : UNDER_ICE, aimed));
}

export type BotResult = {
  score: number;
  seconds: number;
  breaths: number;
  deaths: Record<HitWhy, number>;
  livesLost: number;
  maxObjs: number;
  maxFloes: number;
  /** Kleinstes beobachtetes Zeitfenster (s) unter einer Lücke. */
  minWindow: number;
};

/** Ein Spiel mit dem Bot; `immortal` = Leben auffüllen (Langzeit-/Fairness-Läufe), Treffer werden trotzdem gezählt. */
export function playBot(
  skill: Skill,
  seed: number,
  opt: { rules?: Rules; maxT?: number; immortal?: boolean; dt?: number } = {},
): BotResult {
  const rules = opt.rules ?? RULES;
  const game = rng(seed),
    bot = rng(seed ^ 0x5bd1e995);
  const s = createState(game, rules);
  const env: Env = { rnd: game, masks: SHAPE_MASKS, left: 0, rules };
  const k = SKILL[skill];
  const deaths: Record<HitWhy, number> = {
    "Hai!": 0,
    "Felsen!": 0,
    "Autsch, Eis!": 0,
    "Keine Luft!": 0,
  };
  let lost = 0,
    maxObjs = 0,
    maxFloes = 0,
    minWindow = 99;
  let target = 470,
    nextDecision = 0,
    careless = 0;
  const dt = opt.dt ?? 1 / 60;
  const maxT = opt.maxT ?? 900;
  const ev = {
    hit: (why: HitWhy) => {
      deaths[why]++;
      lost++;
    },
  };
  while (!s.over && s.t < maxT) {
    if (s.t >= nextDecision) {
      if (careless <= 0 && bot() < k.slip * k.react * 4) careless = 0.6;
      target = decide(s, k, bot, careless > 0, rules.airSeconds(s.t));
      nextDecision = s.t + k.react;
    }
    careless -= dt;
    const hold = s.y + s.vy * 0.22 > target;
    stepGame(s, dt, hold, env, ev);
    if (opt.immortal && s.lives < 3) s.lives = 3;
    maxObjs = Math.max(maxObjs, s.objs.length);
    maxFloes = Math.max(maxFloes, s.floes.length);
    for (const g of gapsOf(s))
      if (g.x0 > WX) minWindow = Math.min(minWindow, (g.x1 - g.x0 - WW) / Math.max(1, s.speed));
  }
  return {
    score: s.score,
    seconds: s.t,
    breaths: s.breaths,
    deaths,
    livesLost: lost,
    maxObjs,
    maxFloes,
    minWindow,
  };
}
