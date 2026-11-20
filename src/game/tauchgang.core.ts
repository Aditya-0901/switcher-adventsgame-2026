/**
 * Tauchgang – Spielablauf ohne Darstellung: Wal-Physik, Luft, Eisschollen/Luftlücken, faire Spawns, Kollision,
 * Punkte, Herzen. Läuft im Spiel (spiel.tauchgang.tsx), in Tests und in der Bot-Simulation (src/sim) identisch.
 * Effekte und Klänge hängen über Ereignisse an; sie verändern den Zustand und den Spiel-Zufall nie.
 */
import { ASSETS, type Asset } from "./assets";
import { masksOverlap, type Mask, type Pose } from "./collision";
import { TIERS } from "./games";
import {
  BREATH_BELOW,
  FLOE_H,
  FLOE_TOP,
  FLOOR,
  INVULN_S,
  PICKUP_HIT,
  PRODUCT_POINTS,
  PRODUCT_W,
  REST_Y,
  SPAWN,
  SURF,
  W,
  WH,
  WHALE,
  WW,
  WX,
  RULES,
  type Rules,
} from "./tauchgang.config";
import { AIR_LOW, airBeepInterval, whaleAngle } from "./tauchgang.fx";

export type Kind = "rock" | "shark" | "product" | "heart";
export type Obj = {
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  asset: Asset;
  /** Eigenbewegung (px/s, negativ = nach links). */
  vx: number;
  phase: number;
  dead?: boolean;
  /** Hindernis hat schon getroffen (oder wurde während der Unverwundbarkeit berührt): nie ein zweites Mal. */
  hit?: boolean;
  /** Knapp verfehlt (für die Reaktion des Wals). */
  close?: boolean;
  passed?: boolean;
};
export type Floe = { x: number; w: number; bear: boolean; hit?: boolean };
export type Gap = { x0: number; x1: number };
export type HitWhy = "Hai!" | "Felsen!" | "Autsch, Eis!" | "Keine Luft!";

export type State = {
  /** Spielzeit (s, nur während des Spiels; Pause friert sie ein). */
  t: number;
  /** Zeit vor dem Start (Wal wippt). */
  t0: number;
  scroll: number;
  speed: number;
  y: number;
  vy: number;
  air: number;
  lives: number;
  score: number;
  invuln: number;
  fountain: number;
  over: boolean;
  /** Zeit seit Spielende (s). */
  overT: number;
  level: number;
  objs: Obj[];
  floes: Floe[];
  floeEnd: number;
  nextRock: number;
  nextProduct: number;
  nextShark: number;
  nextHeart: number;
  beepT: number;
  inZone: boolean;
  /** Anzahl erreichter Gutschein-Stufen (Meilensteine im Spiel). */
  milestones: number;
  breaths: number;
  hold: boolean;
};

export type Events = {
  collect?: (o: Obj) => void;
  heart?: (o: Obj) => void;
  /** Herz verloren (Leben schon abgezogen); `at` = Trefferstelle (Welt). */
  hit?: (why: HitWhy, at: { x: number; y: number }) => void;
  over?: () => void;
  breath?: () => void;
  zone?: (inside: boolean) => void;
  nearMiss?: (o: Obj) => void;
  level?: (n: number) => void;
  milestone?: (pct: number) => void;
  airLow?: () => void;
};

/** Kollisionsmasken: im Spiel aus den PNG-Alphas (collision.ts), in der Simulation aus einfachen Formen. */
export type Masks = {
  whale: () => Mask;
  floe: (w: number, h: number) => Mask;
  obj: (o: Obj) => Mask;
  solid: Mask;
};
export type Env = {
  rnd: () => number;
  masks: Masks;
  /** Linker sichtbarer Rand in Welt-x (≤ 0 auf breiten/kurzen Bildschirmen). */
  left: number;
  /** Schwierigkeitskurven; ohne Angabe die des Spiels (tauchgang.config.ts). */
  rules?: Rules;
};

const TAUCH = TIERS.tauchgang;
/** Feste Teilschritte: gleiche Physik bei 30, 60 oder 144 Bildern pro Sekunde. */
export const SUBSTEP = 1 / 120;
const SPAWN_MARGIN = 30;
const FLOE_BOTTOM = FLOE_TOP + FLOE_H;

export function createState(rnd: () => number, rules: Rules = RULES): State {
  const s: State = {
    t: 0,
    t0: 0,
    scroll: 0,
    speed: rules.scrollSpeed(0),
    y: REST_Y,
    vy: 0,
    air: 1,
    lives: 3,
    score: 0,
    invuln: 0,
    fountain: 0,
    over: false,
    overT: 0,
    level: 0,
    objs: [],
    floes: [{ x: -244, w: 264, bear: false }],
    floeEnd: 20,
    nextRock: 300,
    nextProduct: 120,
    nextShark: 9,
    nextHeart: 20,
    beepT: 0,
    inZone: false,
    milestones: 0,
    breaths: 0,
    hold: false,
  };
  spawnFloes(s, rnd, rules);
  return s;
}

// ---------- Posen (Kollision und Zeichnung teilen sie) ----------
export const whalePose = (s: Pick<State, "y" | "vy">): Pose => ({
  x: WX - WW / 2,
  y: s.y - WH / 2,
  w: WW,
  h: WH,
  angle: whaleAngle(s.vy),
});
export const floePose = (f: Floe): Pose => ({ x: f.x, y: FLOE_TOP, w: f.w, h: FLOE_H });
export const bob = (o: Obj) =>
  o.kind === "shark"
    ? Math.sin(o.phase * 2) * 4
    : o.kind === "product" || o.kind === "heart"
      ? Math.sin(o.phase) * 8
      : 0;
export const objectPose = (o: Obj): Pose => ({ x: o.x, y: o.y + bob(o), w: o.w, h: o.h });

/** Offene Wasserflächen zwischen den Schollen (Welt-x). */
export function gapsOf(s: Pick<State, "floes">): Gap[] {
  const g: Gap[] = [];
  for (let i = 0; i < s.floes.length - 1; i++) {
    const a = s.floes[i]!,
      b = s.floes[i + 1]!;
    if (b.x > a.x + a.w) g.push({ x0: a.x + a.w, x1: b.x });
  }
  return g;
}
/** Wal ganz unter einer Lücke (mit 10 px Rand): hier kann er sicher auftauchen. */
export const zoneOf = (s: Pick<State, "floes">) =>
  gapsOf(s).find((g) => WX - WW / 2 + 10 >= g.x0 && WX + WW / 2 - 10 <= g.x1) ?? null;

const pickupOverlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => {
  const sx = (1 - PICKUP_HIT) / 2;
  const ax = a.x + a.w * sx,
    ay = a.y + a.h * sx,
    aw = a.w * PICKUP_HIT,
    ah = a.h * PICKUP_HIT;
  const bx = b.x + b.w * sx,
    by = b.y + b.h * sx,
    bw = b.w * PICKUP_HIT,
    bh = b.h * PICKUP_HIT;
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
};
/** Abstand zweier Rechtecke (> 0 = getrennt), als schnelle Vorprüfung vor den Masken. */
const boxGap = (a: Pose, b: Pose) =>
  Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));

// ---------- Eisschollen ----------
export function spawnFloes(s: State, rnd: () => number, rules: Rules = RULES) {
  while (s.floeEnd < W + 400) {
    // Breite für das Tempo, mit dem der Wal diese Lücke tatsächlich erreicht (sie liegt noch rechts vor ihm).
    const tArrive = s.t + Math.max(0, s.floeEnd - WX) / Math.max(1, s.speed);
    const gap = rules.gapWidth(tArrive, rnd());
    const w = rules.floeWidth(tArrive, rnd(), gap);
    s.floes.push({ x: s.floeEnd + gap, w, bear: rnd() < 0.35 });
    s.floeEnd += gap + w;
  }
}

// ---------- Spawn-Abstände ----------
function clearOfSolids(
  s: State,
  env: Env,
  x: number,
  y: number,
  w: number,
  h: number,
  kinds: Kind[],
  margin = SPAWN_MARGIN,
  floes = true,
) {
  const pad = { x: x - margin, y: y - margin, w: w + 2 * margin, h: h + 2 * margin };
  if (
    floes &&
    s.floes.some((f) =>
      masksOverlap(env.masks.solid, pad, env.masks.floe(f.w, FLOE_H), floePose(f)),
    )
  )
    return false;
  return s.objs.every(
    (o) =>
      !kinds.includes(o.kind) ||
      o.dead ||
      !masksOverlap(env.masks.solid, pad, env.masks.obj(o), objectPose(o)),
  );
}
/** Sucht eine freie Höhe: von py aus schrittweise nach oben; null = verwerfen. */
function freeY(
  s: State,
  env: Env,
  x: number,
  py: number,
  w: number,
  h: number,
  minY: number,
  kinds: Kind[],
  bobPx = 0,
) {
  for (let y = py; y >= minY; y -= 24)
    if (clearOfSolids(s, env, x, y - bobPx, w, h + 2 * bobPx, kinds)) return y;
  return null;
}
const clearOfSharks = (s: State, x: number, y: number, h: number) =>
  s.objs.every(
    (o) => o.kind !== "shark" || Math.abs(o.y + o.h / 2 - (y + h / 2)) > 120 || o.x + o.w < x - 60,
  );
const clearOfProducts = (s: State, y: number, h: number) =>
  s.objs.every(
    (o) => o.kind !== "product" || o.x < W - 260 || Math.abs(o.y + o.h / 2 - (y + h / 2)) > 120,
  );

/**
 * Bleibt mit einem neuen Hai (Höhe y … y+h) noch ein freier senkrechter Korridor (≥ SPAWN.corridor) zwischen
 * Eis-Unterkante, anderen Haien vor dem Wal und den Felsen in der Nähe? Sonst wäre die Stelle unausweichlich.
 */
export function corridorFree(s: Pick<State, "objs">, x: number, y: number, h: number) {
  const blocks: [number, number][] = [[y, y + h]];
  for (const o of s.objs) {
    if (o.dead) continue;
    if (o.kind === "shark" && o.x + o.w > WX - WW) blocks.push([o.y - 4, o.y + o.h + 4]);
    if (o.kind === "rock" && o.x < x + 420 && o.x + o.w > x - 260)
      blocks.push([o.y + o.h * 0.1, FLOOR]);
  }
  blocks.sort((a, b) => a[0] - b[0]);
  let top = FLOE_BOTTOM,
    best = 0;
  for (const [a, b] of blocks) {
    if (a > top) best = Math.max(best, a - top);
    top = Math.max(top, b);
  }
  best = Math.max(best, FLOOR - top);
  return best >= SPAWN.corridor;
}

// ---------- Schritt ----------
/** Vor dem Start: Wal wippt an der Ruheposition. */
export function idle(s: State, dt: number) {
  s.t0 += dt;
  s.y = REST_Y + Math.sin(s.t0 * 2) * 8;
}

/** Spielzeit dt (s) fortschreiben, in festen Teilschritten. */
export function stepGame(s: State, dt: number, hold: boolean, env: Env, ev: Events = {}) {
  let left = Math.min(dt, 0.1);
  while (left > 1e-9) {
    const h = Math.min(SUBSTEP, left);
    left -= h;
    if (s.over) overStep(s, h, env);
    else step(s, h, hold, env, ev);
  }
}

/** Nach dem Spielende: Welt läuft aus, der Wal sinkt langsam und kippt (nur Darstellung, keine Treffer mehr). */
function overStep(s: State, dt: number, env: Env) {
  s.overT += dt;
  s.speed = Math.max(0, s.speed - s.speed * Math.min(1, dt * 2.5));
  const dx = s.speed * dt;
  s.scroll += dx;
  for (const f of s.floes) f.x -= dx;
  for (const o of s.objs) o.x += -dx + o.vx * dt * 0.3;
  s.vy = Math.min(70, s.vy + 60 * dt);
  s.y = Math.min(WHALE.maxY, s.y + s.vy * dt);
  s.objs = s.objs.filter((o) => o.x + o.w > Math.min(-60, env.left - 20));
}

function step(s: State, dt: number, hold: boolean, env: Env, ev: Events) {
  const { rnd, masks } = env;
  const R = env.rules ?? RULES;
  s.t += dt;
  s.hold = hold;
  const lv = R.speedLevel(s.t);
  if (lv > s.level) {
    s.level = lv;
    ev.level?.(lv);
  }
  s.speed = R.scrollSpeed(s.t);
  const dx = s.speed * dt;
  s.scroll += dx;
  s.invuln = Math.max(0, s.invuln - dt);
  s.fountain = Math.max(0, s.fountain - dt);

  const lose = (why: HitWhy, at: { x: number; y: number }) => {
    if (s.invuln > 0 || s.over) return false;
    s.lives -= 1;
    s.invuln = INVULN_S;
    ev.hit?.(why, at);
    if (s.lives <= 0) {
      s.over = true;
      s.overT = 0;
      ev.over?.();
    }
    return true;
  };

  // Wal-Physik
  s.vy += (hold ? -WHALE.rise : WHALE.sink) * dt;
  s.vy = Math.max(-WHALE.maxUp, Math.min(WHALE.maxDown, s.vy));
  s.y += s.vy * dt;
  if (s.y > WHALE.maxY) {
    s.y = WHALE.maxY;
    s.vy = 0;
  }

  // Eis: genaue Form inkl. Unterwasser-Teil. Dieselbe Scholle schadet nur einmal; danach blockt sie nur.
  const wp = whalePose(s);
  let onIce = false;
  for (const f of s.floes) {
    if (f.x > WX + WW || f.x + f.w < WX - WW) continue;
    if (!masksOverlap(masks.whale(), wp, masks.floe(f.w, FLOE_H), floePose(f))) continue;
    onIce = true;
    if (!f.hit) {
      f.hit = true;
      lose("Autsch, Eis!", { x: WX, y: s.y - 32 });
    }
  }
  if (onIce) s.vy = Math.max(s.vy, 220);
  if (s.y <= WHALE.minY) {
    s.y = WHALE.minY;
    if (!onIce) {
      if (s.air < BREATH_BELOW) {
        s.fountain = 0.9;
        s.breaths++;
        ev.breath?.();
      }
      s.air = 1;
      s.vy = Math.max(s.vy, 0);
    }
  }

  // Luftlücke: Rückmeldung beim Hinein- und Hinausschwimmen
  const inZone = !!zoneOf(s);
  if (inZone !== s.inZone) {
    s.inZone = inZone;
    ev.zone?.(inZone);
  }

  // Luft
  s.air -= dt / R.airSeconds(s.t);
  s.beepT -= dt;
  if (s.air < AIR_LOW && s.beepT <= 0) {
    ev.airLow?.();
    s.beepT = airBeepInterval(s.air);
  }
  if (s.air <= 0) {
    // Nur wenn das Herz wirklich abgezogen wird, gibt es die halbe Luft zurück. Während der Unverwundbarkeit
    // bleibt die Luft bei 0, und der Treffer folgt, sobald sie endet (früher: Luft geschenkt, kein Herz verloren).
    s.air = 0;
    if (lose("Keine Luft!", { x: WX + 50, y: s.y })) s.air = 0.5;
  }

  // Eisschollen
  for (const f of s.floes) f.x -= dx;
  s.floes = s.floes.filter((f) => f.x + f.w > env.left - 50);
  s.floeEnd -= dx;
  spawnFloes(s, rnd, R);

  // Spawns (distanz- bzw. zeitbasiert; alle Kurven aus tauchgang.config.ts, begrenzt)
  if (s.t > R.rockFreeSeconds) s.nextRock -= dx;
  if (s.nextRock <= 0) {
    const a = ASSETS.tauchgang.fels[Math.floor(rnd() * 3)] ?? ASSETS.tauchgang.fels[0];
    const k = R.rockScale(s.t, rnd(), a.h);
    const w = a.w * k,
      h = a.h * k;
    if (
      clearOfSolids(
        s,
        env,
        W + 20,
        FLOOR - h + 14,
        w,
        h,
        ["product", "heart", "shark"],
        SPAWN_MARGIN + 8,
        false,
      )
    ) {
      s.objs.push({ kind: "rock", x: W + 20, y: FLOOR - h + 14, w, h, asset: a, vx: 0, phase: 0 });
      s.nextRock = R.rockGap(s.t, rnd());
    } else s.nextRock = 40;
  }
  s.nextProduct -= dx;
  if (s.nextProduct <= 0) {
    const a = ASSETS.products[Math.floor(rnd() * ASSETS.products.length)] ?? ASSETS.products[0];
    const ph = (PRODUCT_W * a.h) / a.w;
    let py = SURF + 50 + rnd() * (FLOOR - 160 - (SURF + 50));
    for (let i = 0; i < 8 && !clearOfSharks(s, W + 20, py, 70); i++)
      py = SURF + 50 + rnd() * (FLOOR - 160 - (SURF + 50));
    // Ganz über dem Meeresgrund (hohe Produkte wie Hosen sonst teilweise im vorderen Grund versteckt).
    py = Math.min(py, FLOOR - 24 - ph);
    const fy = clearOfSharks(s, W + 20, py, 70)
      ? freeY(s, env, W + 20, py, PRODUCT_W, ph, SURF + 50, ["rock", "shark"], 8)
      : null;
    if (fy !== null)
      s.objs.push({
        kind: "product",
        x: W + 20,
        y: fy,
        w: PRODUCT_W,
        h: ph,
        asset: a,
        vx: 0,
        phase: rnd() * 6,
      });
    s.nextProduct = R.productGap(rnd());
  }
  s.nextShark -= dt;
  if (s.nextShark <= 0) {
    const a = ASSETS.tauchgang.hai;
    const own = R.sharkSpeed(s.t, rnd());
    const x = W + 30 + R.sharkLead(s.t, own);
    let placed = false;
    for (let i = 0; i < 8 && !placed; i++) {
      let sy = SURF + 70 + rnd() * (FLOOR - 140 - (SURF + 70));
      for (let j = 0; j < 4 && !clearOfProducts(s, sy, a.h); j++)
        sy = SURF + 70 + rnd() * (FLOOR - 140 - (SURF + 70));
      const fy = freeY(
        s,
        env,
        x,
        sy,
        a.w,
        a.h,
        SURF + 70,
        ["rock", "product", "heart", "shark"],
        4,
      );
      if (fy !== null && corridorFree(s, x, fy, a.h)) {
        s.objs.push({
          kind: "shark",
          x,
          y: fy,
          w: a.w,
          h: a.h,
          asset: a,
          vx: -own,
          phase: rnd() * 6,
        });
        placed = true;
      }
    }
    s.nextShark = placed ? R.sharkInterval(s.t, rnd()) : 0.5;
  }
  s.nextHeart -= dt;
  if (s.nextHeart <= 0) {
    if (s.lives < 3) {
      const a = ASSETS.tauchgang.herzBlase;
      const hy = freeY(
        s,
        env,
        W + 20,
        SURF + 80 + rnd() * (FLOOR - 200 - (SURF + 80)),
        a.w,
        a.h,
        SURF + 80,
        ["rock", "shark"],
        8,
      );
      if (hy !== null)
        s.objs.push({ kind: "heart", x: W + 20, y: hy, w: a.w, h: a.h, asset: a, vx: 0, phase: 0 });
    }
    s.nextHeart = R.heartInterval(rnd());
  }

  // Bewegung, Treffer, knappe Ausweichmanöver
  const whaleBox = { x: WX - WW / 2, y: s.y - WH / 2, w: WW, h: WH };
  const near = { ...wp, x: wp.x - WW * 0.15, y: wp.y - WH * 0.25, w: WW * 1.3, h: WH * 1.5 };
  for (const o of s.objs) {
    o.x += -dx + o.vx * dt;
    o.phase += dt * 2;
    if (o.dead) continue;
    const p = objectPose(o);
    if (o.kind === "product" || o.kind === "heart") {
      if (!pickupOverlap(whaleBox, p)) continue;
      o.dead = true;
      if (o.kind === "product") {
        const before = s.score;
        s.score += PRODUCT_POINTS;
        ev.collect?.(o);
        for (const tier of TAUCH) {
          if (before < tier.at && s.score >= tier.at) {
            s.milestones++;
            ev.milestone?.(tier.pct);
          }
        }
      } else {
        s.lives = Math.min(3, s.lives + 1);
        ev.heart?.(o);
      }
      continue;
    }
    if (o.hit) continue;
    if (boxGap(near, p) > 0) {
      if (o.close && !o.passed && o.x + o.w < WX - WW / 2) {
        o.passed = true;
        ev.nearMiss?.(o);
      }
      continue;
    }
    if (masksOverlap(masks.whale(), wp, masks.obj(o), p)) {
      // Trifft genau einmal; während der Unverwundbarkeit berührt = verbraucht (kein Schaden, auch später nicht).
      o.hit = true;
      lose(
        o.kind === "shark" ? "Hai!" : "Felsen!",
        o.kind === "rock" ? { x: WX + 20, y: s.y + 28 } : { x: WX + 48, y: s.y },
      );
    } else if (!o.close && masksOverlap(masks.whale(), near, masks.obj(o), p)) o.close = true;
  }
  s.objs = s.objs.filter((o) => !o.dead && o.x + o.w > Math.min(-60, env.left - 20));
}
