/**
 * Bescherung – Spielkern ohne Zeichnen: Häuser, Geschenke, Möwen, Wind, Punkte, Herzen, Serie.
 * Regeln und Schwierigkeit stammen aus `bescherung.config.ts`; die Route zeichnet nur und leitet Eingaben weiter.
 *
 * Verlässlichkeit (16.11.2026):
 * - Bildrate: jeder Frame wird in Teilschritte ≤ 1/240 s zerlegt, die genau an Ereignissen enden (Wind, Möwe,
 *   Tempostufe). Flugbahnen und Häuser werden exakt (geschlossene Formeln) bewegt, der Kamin-Durchgang exakt
 *   zwischen zwei Teilschritten bestimmt – gleiche Würfe treffen bei 30, 60, 120 und 144 Bildern/s gleich.
 * - Zielhilfe = echte Flugbahn: `aimPath` nutzt dieselben Formeln wie der Flug.
 * - Zufall: Spielzufall (Häuser, Gold, Abstände, Wind, Möwen) und Deko-Zufall (Rauchwölkchen) sind getrennte,
 *   reproduzierbare Ströme pro Runde.
 * - Geometrie: Hausränder und Schneekante sind fest (aus den PNG-Alphakanälen gemessen) und ändern sich nicht
 *   mehr während einer Runde, wenn Bilder nachladen.
 */
import type { SfxName } from "@/game/sound";
import { ASSETS } from "@/game/assets";
import {
  MAGNET_HEIGHT,
  MAX_GIFTS_IN_AIR,
  POWER_EXP,
  chimneyTolerance,
  goldAllowed,
  houseGap,
  houseSpeed,
  houseVariants,
  isBullseye,
  magnetRadius,
  missCostsHeart,
  phaseOf,
  windStrength,
  gullBody,
} from "@/game/bescherung.config";
import {
  HEART_FULL_BONUS,
  HEART_TARGETS,
  nextDeliveryStreak,
  seriesReward,
} from "@/game/heart-series";

export const W = 390;
export const GROUND = 576;
export const WHALE_X = 8; // Wal vollständig im Bild
export const LAUNCH = { x: WHALE_X + 158, y: 650 } as const;
export const GRAV = 620;
/** Längster wirksamer Zug (Welt-px): mehr ziehen gibt nicht mehr Kraft. */
export const MAX_DRAG = 200;
/** Kürzester Zug, der wirft – ein einfaches Tippen wirft nie. */
export const MIN_DRAG = 20;
/** Mindest-Aufwärtstempo (px/s): Züge zur Seite oder nach unten werfen nicht. */
export const MIN_UP_SPEED = 40;
export const POWER = 600; // Abwurfgeschwindigkeit bei 120 px Wisch
export const GIFT_W = 34;
export const GIFT_H = (34 * 48) / 56;
export const CHIMNEY_W = 26;
/** Längster Teilschritt der Simulation (s). */
export const STEP = 1 / 240;
/** Häuser stehen ~6 px in der Schneedecke: sichtbare Unterkante auf Ufer-Oberkante + 6. */
export const UFER_Y = 558;
export const SINK = 6;

const B = ASSETS.bescherung;

/** Transparenter Rand unter den Häusern und Schneekante im Ufer-Bild (logische px). */
export type Geometry = { housePad: readonly number[]; uferTop: number };
/**
 * Aus den Alphakanälen von haus_1..3.png und layer_ufer.png gemessen (16.11.2026, Browser).
 * Vorher galt bis zum Nachladen der Bilder 5 statt 10 px: die Kamine sprangen kurz nach Spielstart um 5 px.
 */
export const MEASURED_GEOMETRY: Geometry = { housePad: [12, 12, 12], uferTop: 10 };

export type House = {
  x: number;
  v: number;
  gold: boolean;
  delivered: boolean;
  missed: boolean;
  hitT?: number;
};
export type Gift = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  dead: boolean;
  inert: boolean;
  magnet?: boolean;
};
export type Gull = { x: number; y: number; vx: number };
export type Puff = { x: number; y: number; vx: number; vy: number; t: number; spark: boolean };
export type Drag = { sx: number; sy: number; x: number; y: number };
export type Tone = "good" | "bad";

/** Was die Route nach einem Schritt ausführt (Ton, Meldung, Fontäne, Rundenende). */
export type BEvent =
  | { kind: "sfx"; name: SfxName }
  | { kind: "toast"; text: string; x: number; y: number; tone?: Tone; delay?: number }
  | { kind: "throw"; vx: number; vy: number }
  | { kind: "delivered"; x: number; y: number; gold: boolean; full: boolean; points: number }
  | { kind: "heart"; bonus: number }
  | { kind: "over" };

// ---------- Zufall ----------
export type Rng = () => number;
/** mulberry32 – reproduzierbar, schnell. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const inRange = (r: Rng, a: number, b: number) => a + r() * (b - a);

// ---------- Geometrie ----------
export const houseRect = (geo: Geometry, h: Pick<House, "x" | "v">) => {
  const a = B.haeuser[h.v]!;
  const bottom = UFER_Y + geo.uferTop + SINK + (geo.housePad[h.v] ?? 0);
  return { x: h.x, y: bottom - a.h, w: a.w, h: a.h };
};
/** Linke Oberkante des Kamins. */
export const chimney = (geo: Geometry, h: Pick<House, "x" | "v">) => {
  const r = houseRect(geo, h);
  const k = B.kaminAnker[h.v]!;
  return { x: r.x + k.x, y: r.y + k.y };
};

// ---------- Zustand ----------
export type BState = {
  seed: number;
  rng: Rng;
  deco: Rng;
  geo: Geometry;
  started: boolean;
  over: boolean;
  t: number;
  scroll: number;
  score: number;
  lives: number;
  streak: number;
  delivered: number;
  throws: number;
  fourthThrowAt: number;
  level: number;
  houses: House[];
  gifts: Gift[];
  gulls: Gull[];
  puffs: Puff[];
  wind: number;
  nextWind: number;
  nextGull: number;
  warnedMiss: boolean;
  drag: Drag | null;
  events: BEvent[];
};

const newHouse = (s: BState, x: number): House => {
  const vs = houseVariants(s.t);
  const v = vs[Math.floor(s.rng() * vs.length)]!;
  return { x, v, gold: goldAllowed(s.t) && s.rng() < 1 / 6, delivered: false, missed: false };
};

export function createGame(seed: number, geo: Geometry = MEASURED_GEOMETRY): BState {
  const s: BState = {
    seed,
    rng: seededRng(seed),
    deco: seededRng(seed ^ 0x5bd1e995),
    geo,
    started: false,
    over: false,
    t: 0,
    scroll: 0,
    score: 0,
    lives: 3,
    streak: 0,
    delivered: 0,
    throws: 0,
    fourthThrowAt: 15,
    level: 0,
    houses: [],
    gifts: [],
    gulls: [],
    puffs: [],
    wind: 0,
    nextWind: 60,
    nextGull: 75,
    warnedMiss: false,
    drag: null,
    events: [],
  };
  s.houses.push(newHouse(s, 250));
  return s;
}

export const start = (s: BState) => {
  s.started = true;
};

/** Wischvektor (Welt-px) → Abwurfgeschwindigkeit; 120 px Wisch ≈ Kamin-Niveau, leicht degressiv. */
export function launchVel(d: Drag) {
  let dx = d.x - d.sx,
    dy = d.y - d.sy;
  const len = Math.hypot(dx, dy);
  if (len > MAX_DRAG) {
    dx *= MAX_DRAG / len;
    dy *= MAX_DRAG / len;
  }
  const l = Math.min(len, MAX_DRAG);
  const speed = l < 1 ? 0 : POWER * Math.pow(l / 120, POWER_EXP);
  return { vx: (dx / Math.max(1, l)) * speed, vy: (dy / Math.max(1, l)) * speed, len };
}
/** Gültiger Wurf: nach oben und lang genug. */
export const validThrow = (v: { vy: number; len: number }) =>
  v.vy <= -MIN_UP_SPEED && v.len >= MIN_DRAG;
export function giftsInAir(s: BState) {
  let n = 0;
  for (const g of s.gifts) if (!g.dead && !g.inert) n++;
  return n;
}
/** Entfernt Elemente an Ort und Stelle (keine neuen Arrays in der Spielschleife). */
function compact<T>(a: T[], keep: (x: T) => boolean) {
  let j = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    if (keep(x)) a[j++] = x;
  }
  a.length = j;
}
const puffAlive = (p: Puff) => p.t < 0.6;
const gullInView = (gu: Gull) => gu.x > -80 && gu.x < W + 80;
const giftAlive = (g: Gift) => !g.dead;

/** Wurf aus einem beendeten Wisch. Gibt das Geschenk zurück oder null (ungültig, Runde vorbei, drei in der Luft). */
export function tryThrow(s: BState, d: Drag): Gift | null {
  if (!s.started || s.over) return null;
  const v = launchVel(d);
  if (!validThrow(v)) return null;
  if (giftsInAir(s) >= MAX_GIFTS_IN_AIR) return null;
  s.throws += 1;
  if (s.throws === 4) s.fourthThrowAt = s.t;
  const g: Gift = {
    x: LAUNCH.x,
    y: LAUNCH.y,
    vx: v.vx,
    vy: v.vy,
    rot: 0,
    dead: false,
    inert: false,
  };
  s.gifts.push(g);
  s.events.push({ kind: "sfx", name: "throw" }, { kind: "throw", vx: v.vx, vy: v.vy });
  return g;
}

// ---------- Flugbahn (eine Quelle für Flug, Zielhilfe und Bot) ----------
/** Exakte Position nach τ Sekunden bei konstantem Wind. */
export const flightAt = (vx: number, vy: number, wind: number, tau: number) => ({
  x: LAUNCH.x + vx * tau + 0.5 * wind * tau * tau,
  y: LAUNCH.y + vy * tau + 0.5 * GRAV * tau * tau,
});
/** Zielhilfe: Punkte im Abstand 1/45 s auf der echten Flugbahn (wie bisher max. 60 Punkte, bis y ≥ 700). */
export function aimPath(vx: number, vy: number, wind: number, share = 1) {
  const pts: { x: number; y: number }[] = [{ x: LAUNCH.x, y: LAUNCH.y }];
  const n = Math.round(60 * share);
  for (let i = 1; i <= n; i++) {
    const p = flightAt(vx, vy, wind, i / 45);
    pts.push(p);
    if (p.y >= 700) break;
  }
  return pts;
}
/** Zeit (s), zu der der Flug absteigend die Höhe y erreicht, oder null. */
export function descendTime(vy: number, y: number) {
  const disc = vy * vy + 2 * GRAV * (y - LAUNCH.y);
  if (disc < 0) return null;
  return (-vy + Math.sqrt(disc)) / GRAV;
}

// ---------- Simulation ----------
const toast = (s: BState, text: string, x: number, y: number, tone?: Tone, delay?: number) =>
  s.events.push({
    kind: "toast",
    text,
    x,
    y,
    ...(tone ? { tone } : {}),
    ...(delay ? { delay } : {}),
  });
const clampX = (x: number) => Math.min(330, Math.max(60, x));

function lose(s: BState, why: string, x: number) {
  s.lives -= 1;
  s.streak = 0;
  toast(s, why, Math.max(60, x), 420, "bad");
  if (s.lives <= 0 && !s.over) {
    s.over = true;
    s.events.push({ kind: "over" });
  }
}

function hitChimney(s: BState, g: Gift, h: House, rel: number) {
  const c = chimney(s.geo, h);
  h.delivered = true;
  h.hitT = 0;
  s.delivered += 1;
  for (let i = 0; i < 14; i++)
    s.puffs.push({
      x: c.x + 13 + inRange(s.deco, -6, 6),
      y: c.y + 2,
      vx: inRange(s.deco, -40, 40),
      vy: inRange(s.deco, -90, -30),
      t: 0,
      spark: i % 3 === 0,
    });
  g.dead = true;
  const full = isBullseye(rel, !!g.magnet);
  s.streak = nextDeliveryStreak(s.streak, "delivered");
  let pts = full ? 20 : 10;
  if (s.streak >= 3) pts *= 2;
  if (h.gold) pts *= 3;
  s.score += pts;
  s.events.push(
    { kind: "sfx", name: h.gold ? "gold" : full ? "bullseye" : "chimney" },
    { kind: "delivered", x: c.x + 13, y: c.y, gold: h.gold, full, points: pts },
  );
  toast(s, full ? `Volltreffer! +${pts}` : `+${pts}`, clampX(c.x + 13), c.y - 40);
  if (h.gold) toast(s, "Gold ×3", clampX(c.x + 13), c.y - 80, undefined, 200);
  const heart = seriesReward(s.streak, HEART_TARGETS.bescherung, s.lives);
  if (heart.earned) {
    s.lives = heart.lives;
    s.score += heart.bonus;
    s.events.push({ kind: "heart", bonus: heart.bonus });
    toast(
      s,
      heart.bonus ? `Herzen voll +${HEART_FULL_BONUS}` : "+1 Herz",
      195,
      300,
      undefined,
      500,
    );
  }
}

/** Nächster Zeitpunkt, an dem sich das Häusertempo sprunghaft/knickig ändert (Teilschritte enden dort). */
const nextSpeedChange = (t: number) =>
  t < 60 ? 60 : 60 + 12 * (Math.floor((t - 60) / 12 + 1e-9) + 1);
const EPS = 1e-9;

/** Ein Teilschritt der Länge h (≤ STEP), endet höchstens an einem Ereignis. */
function stepOnce(s: BState, h: number) {
  const v = houseSpeed(s.t + h / 2); // exakt: innerhalb eines Teilschritts linear oder konstant
  s.t += h;
  const lv = s.t < 90 ? phaseOf(s.t) - 1 : 4 + Math.floor((s.t - 90) / 15);
  if (lv > s.level) {
    s.level = lv;
    toast(s, lv === 3 ? "Möwen!" : lv === 2 ? "Wind!" : "Schneller!", 195, 200);
  }
  const dx = v * h;
  s.scroll += dx;

  if (s.t >= s.nextWind - EPS) {
    s.wind = (s.rng() < 0.5 ? -1 : 1) * windStrength(s.t, s.rng);
    if (s.wind !== 0) s.events.push({ kind: "sfx", name: "wind" });
    s.nextWind = s.t + inRange(s.rng, 10, 15);
  }
  if (s.t >= s.nextGull - EPS) {
    const fromLeft = s.rng() < 0.5;
    s.gulls.push({
      x: fromLeft ? -60 : W + 10,
      y: inRange(s.rng, 250, 450),
      vx: (fromLeft ? 1 : -1) * inRange(s.rng, 70, 110),
    });
    s.nextGull = s.t + inRange(s.rng, 4, 7);
  }

  // Häuser
  for (const hs of s.houses) {
    hs.x -= dx;
    const r = houseRect(s.geo, hs);
    if (!hs.delivered && !hs.missed && r.x + r.w < 0) {
      hs.missed = true;
      s.events.push({ kind: "sfx", name: "missed" });
      if (missCostsHeart(s.t)) lose(s, "Vergessen!", 60);
      else {
        s.streak = nextDeliveryStreak(s.streak, "houseMissed");
        toast(s, "Vergessen!", 60, 420, "bad");
        if (!s.warnedMiss) {
          s.warnedMiss = true;
          toast(s, "Jedes Haus braucht ein Geschenk!", 195, 360, undefined, 400);
        }
      }
    }
  }
  {
    let j = 0;
    for (const hs of s.houses) if (hs.x + B.haeuser[hs.v]!.w > -20) s.houses[j++] = hs;
    s.houses.length = j;
  }
  const lastH = s.houses.at(-1);
  const lastRight = lastH ? lastH.x + B.haeuser[lastH.v]!.w : 0;
  if (lastRight < W + 40) s.houses.push(newHouse(s, lastRight + inRange(s.rng, ...houseGap(s.t))));

  for (const hs of s.houses) if (hs.hitT !== undefined) hs.hitT += h;
  for (const p of s.puffs) {
    p.t += h;
    p.x += p.vx * h - dx;
    p.y += p.vy * h;
    p.vy *= Math.pow(0.96, h * 60); // wie bisher 0.96 je 60-Hz-Frame, bildratenunabhängig
  }
  compact(s.puffs, puffAlive);

  for (const gu of s.gulls) gu.x += gu.vx * h;
  compact(s.gulls, gullInView);

  // Geschenke: exakte Bewegung bei konstanter Beschleunigung
  const w = s.wind;
  const kMagnet = 1 - Math.exp(-8 * h);
  for (const g of s.gifts) {
    const py = g.y,
      pvy = g.vy;
    g.x += g.vx * h + 0.5 * w * h * h;
    g.vx += w * h;
    g.y += g.vy * h + 0.5 * GRAV * h * h;
    g.vy += GRAV * h;
    g.rot += h * (g.inert ? 6 : 2);
    if (g.y > 720 || g.x < -60 || g.x > W + 60) {
      g.dead = true;
      continue;
    }
    if (g.inert) continue;

    for (const gu of s.gulls) {
      const body = gullBody(gu.x, gu.y, gu.vx, s.t);
      if (Math.abs(g.x - body.x) < body.halfW && Math.abs(g.y - body.y) < body.halfH) {
        g.inert = true;
        g.vx *= 0.2;
        g.vy = 60;
        s.events.push({ kind: "sfx", name: "gull" });
        toast(s, "Möwe!", clampX(g.x), g.y - 30, "bad");
        break; // ein Geschenk trifft höchstens eine Möwe
      }
    }
    if (g.inert) continue;

    // Magnet: fallendes Geschenk nahe einem unbelieferten Kamin sanft hineinlenken
    if (g.vy > 0) {
      const mr = magnetRadius(s.t);
      for (const hs of s.houses) {
        if (hs.delivered || mr <= 0) continue;
        const c = chimney(s.geo, hs);
        const above = c.y - g.y;
        if (above < 0 || above > MAGNET_HEIGHT) continue;
        // Horizontaler Zielfehler an der bewegten Kaminoberkante, nicht hoch über dem Haus.
        const flight = (Math.sqrt(g.vy * g.vy + 2 * GRAV * above) - g.vy) / GRAV;
        const dxh =
          c.x + 13 - houseSpeed(s.t) * flight - (g.x + g.vx * flight + 0.5 * w * flight * flight);
        if (Math.abs(dxh) > 13 + mr) continue;
        if (Math.abs(dxh) <= 7.8) continue; // sauberer Volltreffer bleibt ohne Magnet
        g.magnet = true;
        g.x += dxh * kMagnet;
        break;
      }
    }
    const tol = chimneyTolerance(s.t);
    for (const hs of s.houses) {
      const c = chimney(s.geo, hs);
      if (py < c.y && g.y >= c.y) {
        // exakter Durchgang durch die Kaminoberkante innerhalb des Teilschritts
        const disc = pvy * pvy + 2 * GRAV * (c.y - py);
        const tau = Math.min(h, Math.max(0, (-pvy + Math.sqrt(Math.max(0, disc))) / GRAV));
        const back = h - tau;
        const xAt = g.x - g.vx * back + 0.5 * w * back * back;
        const cxAt = c.x + v * back;
        const rel = xAt - cxAt;
        if (pvy + GRAV * tau > 0 && rel >= -tol && rel <= CHIMNEY_W + tol) {
          if (!hs.delivered) hitChimney(s, g, hs, rel / CHIMNEY_W);
          else {
            g.inert = true;
            g.vy = -Math.abs(g.vy) * 0.3;
          }
          break;
        }
      }
      const r = houseRect(s.geo, hs);
      if (g.vy > 0 && g.x > r.x && g.x < r.x + r.w && g.y > r.y + 12 && g.y < GROUND) {
        g.inert = true;
        s.events.push({ kind: "sfx", name: "bounce" });
        g.vy = -Math.abs(g.vy) * 0.35;
        g.vx = -g.vx * 0.4 - 30;
        break;
      }
    }
  }
  compact(s.gifts, giftAlive);
}

/** Spielzeit um dt weiterführen (Teilschritte ≤ STEP, an Ereignissen geteilt). Stoppt beim Rundenende. */
export function advance(s: BState, dt: number) {
  if (!s.started) return;
  let left = dt;
  while (left > 1e-12 && !s.over) {
    let h = Math.min(STEP, left);
    const dw = s.nextWind - s.t,
      dg = s.nextGull - s.t,
      ds = nextSpeedChange(s.t) - s.t;
    if (dw > 1e-12 && dw < h) h = dw;
    if (dg > 1e-12 && dg < h) h = dg;
    if (ds > 1e-12 && ds < h) h = ds;
    stepOnce(s, h);
    left -= h;
  }
}

/** Ereignisse seit dem letzten Abholen (für Ton, Meldungen, Effekte). */
export const drainEvents = (s: BState) => s.events.splice(0, s.events.length);
