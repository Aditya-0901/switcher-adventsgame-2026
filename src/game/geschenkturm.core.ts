/**
 * Geschenkturm – Spielregeln, Zustand und Berechnungen (ohne DOM, ohne Zeichnen).
 *
 * Koordinaten: Wal, Turm, Meer und fallende Pakete in 844er-Weltkoordinaten; Aufhängung/Seil/hängendes Paket in
 * Bühnen-Koordinaten (Welt = Bühne − Kamera − shift). `World` hält Layout und vermessene Walkontur je Runde,
 * `State` den Spielstand (Feldnamen wie bisher, DEV-Handle `__gt`).
 *
 * Eine massgebliche Rechnung (Spielfehler-Phase 15.11.2026):
 * - `towerFrame` + `worldToTower`/`towerToWorld` beschreiben genau die Transformation, mit der die Szene Wal und Turm
 *   zeichnet. Kollision, Wertung, Vorhersage (Bot) und Zeichnen benutzen nur sie.
 * - Das fallende Paket behält den Seilwinkel beim Loslassen und dreht sich im Fall zur Turmneigung; Kontaktpunkt ist
 *   seine (mitgedrehte) Unterkante. Der Kontaktzeitpunkt wird innerhalb des Teilschritts genau bestimmt.
 * - Seitlich folgt das fallende Paket dem Schaukeln der Turmspitze: Gewertet wird der Versatz, den man beim Loslassen sieht.
 * - Feste Teilschritte (≤ 1/240 s), exakte Fallformel und bildrate-unabhängiges Glätten: gleiches Ergebnis bei 30–240 fps.
 * - Spiel-Zufall (Pendelstart, Böen) und Deko-Zufall (Wolken, Funken) sind getrennt.
 */
import {
  clampTilt,
  finTopUnder,
  landing,
  stability,
  PACKAGE_WIDTH,
  type StackBlock,
  type Support,
} from "@/game/stacking";
import { HEART_TARGETS, nextPerfectStreak, seriesReward } from "@/game/heart-series";
import {
  GUST_DURATION,
  POINTS_PERFECT,
  deliveryBonus,
  gustPush,
  gustsActive,
  heightWobble,
  nextGustIn,
  omegaFor,
  packagesFor,
  swingRangeFor,
  trolleyOffset,
  waveFactor,
} from "@/game/geschenkturm.config";
import type { SfxName } from "@/game/sound";

export const W = 390;
export const PK_W = 112;
export const PK_H = 96;
const WHALE_RIGHT = 390 - 8; // Wal rechts vollständig im Bild
export const WHALE_SCALE = 0.8;
export const WHALE = {
  x: WHALE_RIGHT - 300 * WHALE_SCALE,
  y: 640,
  w: 300 * WHALE_SCALE,
  h: 183 * WHALE_SCALE,
};
export const PIVOT = { x: WHALE.x + WHALE.w / 2, y: WHALE.y + WHALE.h / 2 };
export const START_W = PACKAGE_WIDTH;
export const WATER_Y = 770;
// paket.png hat transparenten Rand und ist leicht schräg: sichtbarer Körper ~80 % der Breite,
// Unterkante bei 84 % der Höhe, Deckel-Fläche bei 28 % → so liegt das nächste Paket auf dem Deckel.
export const VIS = 0.8;
export const VB = 0.84;
export const VT = 0.28;
/** Mitte des sichtbaren Paketkörpers (Anteil der Bildhöhe) – Dreh- und Bezugspunkt fallender Trümmer. */
export const VC = (VB + VT) / 2;

export const hOf = (w: number) => (w * PK_H) / PK_W;
export const slotH = (w: number) => hOf(w) * (VB - VT);

// ---------- Zeitschritt und Glätten (bildrate-unabhängig) ----------
/** Längster Teilschritt der Simulation (s). */
export const SUBSTEP = 1 / 240;
/** Bildrate-unabhängiges Annähern: Anteil des Abstands, der in h Sekunden bei Rate k aufgeholt wird. */
const ease = (k: number, h: number) => 1 - Math.exp(-k * h);
/** Raten so gewählt, dass sie bei 60 fps den früheren Pro-Frame-Faktoren entsprechen (gleiches Gefühl). */
const K_LEAN = -60 * Math.log(1 - 0.12);
const K_CAM = -60 * Math.log(1 - 7 / 60);
const K_ROPE = -60 * Math.log(1 - 2.5 / 60);
const K_GUST = -60 * Math.log(1 - 6 / 60);
/** Fallendes Paket dreht sich vom Seilwinkel zur Turmneigung (Rest bei der Landung < 2 %). */
const K_DROP_ROT = 10;

// ---------- Trümmer (daneben / Einsturz) ----------
export const PIECE_G = 1400;
/** Abstand Körpermitte → Unterkante eines fallenden Pakets (sichtbarer Körper, px). */
export const PIECE_R = 22;
/** Wal-Schubs: Zielbereich der Spritzer (x, sichtbares Wasser links vom Schwanz) und Abstand zur Walkontur (px). */
const FLICK_X = [70, 92, 54, 110];
const FLICK_CLEAR = 4;
/** Restturm kippt nach so vielen Sekunden als Ganzes zum offenen Wasser (links) um, Drehrate (rad/s). */
const SHED_DELAY = 0.5;
const SHED_SPIN = -1.4;
/** Mindestdauer der Sequenz (s) und Sicherheitsgrenze. */
const MISS_MIN = 1.2;
const COLLAPSE_MIN = 1.4;
const SEQUENCE_CAP = 6;
/** Wal-Reaktion als gedämpfte Feder (stetig: neue Stösse addieren sich, nichts springt). */
const REACT_W0 = 2 * Math.PI * 2.2;
const REACT_ZETA = 0.35;

/** Layout und vermessene Walkontur – je Runde neu (kein Zustand zwischen Runden). */
export type World = {
  /** Unten verankerte Verschiebung der Weltkoordinaten (kurze Bildschirme). */
  shift: number;
  anchor: { x: number; y: number };
  /** Aufhängung in Ruhe, senkrecht über der Flossenmitte (beim Vermessen gesetzt). */
  anchorHome: { x: number };
  minRope: number;
  minGap: number;
  /** Fall-Beschleunigung: proportional zur Luft unter dem Paket (minGap), damit die Fallzeit überall gleich ist. */
  gravity: number;
  /** Linke, hochgebogene Schwanzflosse (Auflage); beim Laden alphagenau vermessen. */
  back: Support;
  /** Obere Walkontur je logischem x (0…299, Wal-Bildkoordinaten 300×183): Flosse, Rücken, Mütze. */
  finTops: (number | null)[];
};

export function createWorld(): World {
  return {
    shift: 0,
    anchor: { x: 172, y: 170 },
    anchorHome: { x: 172 },
    minRope: 100,
    minGap: 140,
    gravity: 2000,
    back: { l: WHALE.x, r: WHALE.x + 76 * WHALE_SCALE, y: WHALE.y + 31 * WHALE_SCALE },
    finTops: [],
  };
}

export type Layout = {
  shift: number;
  anchorY: number;
  minRope: number;
  minGap: number;
  gravity: number;
};
export function applyLayout(w: World, l: Layout) {
  w.shift = l.shift;
  w.anchor.y = l.anchorY;
  w.minRope = l.minRope;
  w.minGap = l.minGap;
  w.gravity = l.gravity;
}

/** Ergebnis von `tailSupport` (logische 300×183-Koordinaten) auf den Wal übertragen. */
export function applyFinSupport(w: World, support: Support & { tops: (number | null)[] }) {
  const k = WHALE_SCALE;
  w.finTops = support.tops;
  Object.assign(w.back, {
    l: WHALE.x + support.l * k,
    r: WHALE.x + support.r * k,
    y: WHALE.y + support.y * k,
  });
  w.anchorHome.x = (w.back.l + w.back.r) / 2; // Aufhängung (Ruhelage) senkrecht über der Flossenmitte
  w.anchor.x = w.anchorHome.x;
}

/** Auflagehöhe (Wal-y) unter der Paket-Grundfläche bei Mitte cx: höchster Flossenpunkt. */
export const finY = (w: World, cx: number) => {
  const BACK = w.back;
  if (!w.finTops.length) return BACK.y;
  const half = (START_W * 0.8) / 2,
    k = WHALE_SCALE;
  const l = Math.max(BACK.l, cx - half),
    r = Math.min(BACK.r, cx + half);
  if (r <= l) return BACK.y;
  const t = finTopUnder(w.finTops, (l - WHALE.x) / k, (r - WHALE.x) / k);
  return Number.isFinite(t) ? WHALE.y + t * k : BACK.y;
};

/** Obere Walkontur (Wal-y) bei Wal-x; null ausserhalb des Wals. */
export const whaleTopY = (w: World, x: number) => {
  const i = Math.round((x - WHALE.x) / WHALE_SCALE);
  if (i < 0 || i >= w.finTops.length) return null;
  const t = w.finTops[i];
  return t == null ? null : WHALE.y + t * WHALE_SCALE;
};

/** Kamera: Turmspitze nie höher als Aufhängung + Seil (≥100) + Paket + Luft (≥140). */
export const towerScreenTop = (w: World) => w.anchor.y + w.minRope + hOf(START_W) + w.minGap;

/** Gelandetes Paket: ganzes Bild, konstante Grösse, tatsächlicher Landemittelpunkt (Turm-x). */
export type Block = StackBlock;
/** Fallendes Trümmer-Paket: Mitte des sichtbaren Körpers (Welt), Geschwindigkeit, Drehung. */
export type Piece = {
  x: number;
  y: number;
  w: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  /** Laufende Nummer (Zielpunkt im Wasser, Reihenfolge). */
  n: number;
  /** Schon vom Wal weggeschubst (dann ballistisch bis ins Wasser). */
  flicked: boolean;
  /** Erst so viele Sekunden nach Beginn des laufenden Teilschritts entstanden (genaue Ereigniszeit). */
  lag: number;
};
export type Splash = { x: number; t: number };
export type Sparkle = { x: number; y: number; t: number };
export type Mode = "swing" | "drop" | "topple" | "leave" | "return";
export type Cloud = { x: number; y: number; i: number; v: number };

export type State = {
  t: number;
  score: number;
  lives: number;
  delivery: number;
  over: boolean;
  started: boolean;
  tower: Block[];
  perfectStreak: number;
  gust: number;
  gustDir: number;
  gustT: number;
  nextGust: number;
  cur: { w: number };
  phase: number;
  ropeL: number;
  baseY: number;
  mode: Mode;
  /**
   * Fallendes Paket: x, y = Mitte des sichtbaren Körpers (Welt) = Schwerpunkt, um den es sich nach dem Loslassen dreht;
   * rot = Drehung; fx = zuletzt gesehene Welt-x der Turmspitze (das Paket folgt deren Schaukeln seitlich, siehe stepDrop).
   */
  drop: { x: number; y: number; vy: number; rot: number; fx: number };
  /** Sequenz-Uhr: in "topple" Sekunden seit dem Fehler, in "leave" seit dem Abfahren. */
  anim: number;
  toppleDir: number;
  whaleDx: number;
  cam: number;
  pieces: Piece[];
  splashes: Splash[];
  sparkles: Sparkle[];
  risk: number;
  lean: number;
  warning: boolean;
  tipLevel: number;
  /** Nicht mehr benutzt (Trümmer sind jetzt `pieces`); bleibt leer – Feld für Werkzeuge erhalten. */
  tipped: Block[];
  tipY: number;
  tipX: number;
  clouds: Cloud[];
  /** Wal-Reaktion (Feder): Absinken (px) und Drehung (rad) samt Geschwindigkeiten. */
  reactY: number;
  reactVy: number;
  reactA: number;
  reactVa: number;
  /** Trümmer-Zähler der laufenden Sequenz, nächster Abrutsch-Zeitpunkt, Sequenzzeit, als das letzte Paket ins Wasser fiel. */
  pieceN: number;
  shedAt: number;
  goneAt: number;
  /** Zeitpunkt des laufenden Ereignisses innerhalb des Teilschritts (s) – für neu entstehende Trümmer. */
  eventAt: number;
};

export type Rng = () => number;

/** Reproduzierbare Zufallszahlen (mulberry32); `fork()` kopiert den Stand für Vorhersagen. */
export type SeededRng = Rng & { fork: () => SeededRng };
export function seededRng(seed: number): SeededRng {
  const make = (start: number): SeededRng => {
    let a = start | 0;
    const next = (() => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }) as SeededRng;
    next.fork = () => make(a);
    return next;
  };
  return make(seed >>> 0 || 1);
}

/** Spiel-Zufall (Pendelstart, Böen) und Deko-Zufall (Wolken, Funken) getrennt: Deko verschiebt nie den Spielablauf. */
export type Random = { game: Rng; deco: Rng };
export type SeededRandom = { game: SeededRng; deco: SeededRng };
/** Beide Ströme aus einem Startwert (Deko mit eigenem, abgeleitetem Startwert). */
export const randomFor = (seed: number): SeededRandom => ({
  game: seededRng(seed),
  deco: seededRng(seed ^ 0x5bd1e995),
});
/** Kopie beider Ströme (Vorhersagen verbrauchen den echten Zufall nicht). */
export const forkRandom = (r: SeededRandom): SeededRandom => ({
  game: r.game.fork(),
  deco: r.deco.fork(),
});

const rndIn = (rng: Rng, a: number, b: number) => a + rng() * (b - a);

export function createState(w: World, rnd: Random): State {
  return {
    t: 0,
    score: 0,
    lives: 3,
    delivery: 1,
    over: false,
    started: false,
    tower: [],
    perfectStreak: 0,
    gust: 0,
    gustDir: 1,
    gustT: 0,
    nextGust: 6,
    cur: { w: START_W },
    phase: rndIn(rnd.game, 0, 6),
    ropeL: 0,
    baseY: w.back.y,
    mode: "swing",
    drop: { x: 0, y: 0, vy: 0, rot: 0, fx: 0 },
    anim: 0,
    toppleDir: 1,
    whaleDx: 0,
    cam: 0,
    pieces: [],
    splashes: [],
    sparkles: [],
    risk: 0,
    lean: 0,
    warning: false,
    tipLevel: -1,
    tipped: [],
    tipY: 0,
    tipX: 0,
    clouds: [
      { x: 40, y: 70, i: 0, v: 8 },
      { x: 260, y: 200, i: 1, v: 6 },
    ],
    reactY: 0,
    reactVy: 0,
    reactA: 0,
    reactVa: 0,
    pieceN: 0,
    shedAt: Infinity,
    goneAt: 0,
    eventAt: 0,
  };
}

/** Rückmeldungen an Ton, Meldungen und Navigation – in der Reihenfolge, in der die Regeln sie auslösen. */
export type Events = {
  sfx?: (name: SfxName) => void;
  toast?: (text: string, x: number, y: number, kind?: "bad") => void;
  /** Letztes Herz verloren (einmal je Runde; Punkte stehen fest). */
  gameOver?: (score: number) => void;
  /** Nach dem letzten Herz: Abschluss-Animation fertig – jetzt darf zum Ergebnis gewechselt werden. */
  roundEnd?: (score: number) => void;
};

// ---------- Abgeleitete Grössen ----------
export const amp = (s: State) => 4 * waveFactor(s.delivery);
export const rotAmp = (s: State) => ((2 * Math.PI) / 180) * waveFactor(s.delivery);
export const omega = (s: State) => omegaFor(s.delivery);
/** Wellen: Auf-und-ab des Wals (px). */
export const bob = (s: State) => Math.sin(s.t * 1.6) * amp(s);
/** Wellen: Schaukeln des Wals (rad), Drehpunkt Walmitte. */
export const rot = (s: State) => Math.sin(s.t * 1.6 + 0.6) * rotAmp(s);
/** Wal-Reaktion (Zucken nach Aufprall/Einsturz): zusätzliche Drehung (rad) und Absinken (px). */
export const reaction = (s: State) => ({ a: s.reactA, y: s.reactY });

/**
 * Massgebliche Transformation Wal/Turm ↔ Welt (genau so zeichnet die Szene):
 * Welt = R(a)·(q − PIVOT) + o, mit q = Wal-Koordinaten; Turm: q = R(lean)·(p − l) + l (Drehpunkt Flossenmitte).
 */
export type Frame = { ox: number; oy: number; a: number; lean: number; lx: number; ly: number };
export const towerFrame = (s: State, w: World): Frame => {
  const r = reaction(s);
  return {
    ox: PIVOT.x + s.whaleDx,
    oy: PIVOT.y + bob(s) + r.y,
    a: rot(s) + r.a,
    lean: s.lean,
    lx: (w.back.l + w.back.r) / 2,
    ly: w.back.y,
  };
};
const turn = (a: number, x: number, y: number) => {
  const c = Math.cos(a),
    sn = Math.sin(a);
  return { x: c * x - sn * y, y: sn * x + c * y };
};
export const whaleToWorld = (f: Frame, x: number, y: number) => {
  const v = turn(f.a, x - PIVOT.x, y - PIVOT.y);
  return { x: v.x + f.ox, y: v.y + f.oy };
};
export const worldToWhale = (f: Frame, x: number, y: number) => {
  const v = turn(-f.a, x - f.ox, y - f.oy);
  return { x: v.x + PIVOT.x, y: v.y + PIVOT.y };
};
export const towerToWorld = (f: Frame, x: number, y: number) => {
  const v = turn(f.lean, x - f.lx, y - f.ly);
  return whaleToWorld(f, v.x + f.lx, v.y + f.ly);
};
export const worldToTower = (f: Frame, x: number, y: number) => {
  const q = worldToWhale(f, x, y);
  const v = turn(-f.lean, q.x - f.lx, q.y - f.ly);
  return { x: v.x + f.lx, y: v.y + f.ly };
};

/** Turmspitze (Turm-y): Summe der Pakethöhen über der Auflage. */
export const towerTop = (s: State, w: World, cx?: number) =>
  (s.tower.length ? s.baseY : finY(w, cx ?? w.anchor.x)) -
  s.tower.reduce((sum, b) => sum + slotH(b.w), 0); // Summe der Pakethöhen
/** Auflagefläche (Turm-y) unter Turm-x: Flossenkontur für das erste Paket, sonst der Deckel des obersten. */
export const surfaceY = (s: State, w: World, x: number) => towerTop(s, w, x);
export const ropeTarget = (s: State, w: World) =>
  Math.max(w.minRope, towerTop(s, w) + s.cam + w.shift - w.minGap - hOf(s.cur.w) - w.anchor.y);
export const swingRange = (s: State, w: World) =>
  swingRangeFor(s.delivery, ((w.back.r - w.back.l) / 2) * 0.85);
export const perDelivery = (s: State) => packagesFor(s.delivery);
/** Paket-Position in Bühnen-Koordinaten (Oberkante Mitte); a = Seilwinkel. */
export const hanging = (s: State, w: World) => {
  // Echtes Pendel: θ(t) = θmax·sin(ωt), Position = Aufhängung + L·(sin θ, cos θ).
  const L = s.ropeL || ropeTarget(s, w);
  const thMax = Math.asin(Math.min(0.95, swingRange(s, w) / L));
  const a = thMax * Math.sin(s.phase);
  return {
    x: w.anchor.x + L * Math.sin(a) + s.gust * gustPush(s.delivery),
    y: w.anchor.y + L * Math.cos(a),
    a,
  };
};
/** Drehung des hängenden Pakets (folgt dem Seil, leicht gedämpft) – bleibt beim Loslassen erhalten. */
export const hangingRot = (a: number) => -a * 0.9;

/** Welt-x der sichtbaren Mitte der Auflage (Deckel des obersten Pakets bzw. Flosse) – das Ziel, das Spieler sehen. */
export const targetWorldX = (s: State, w: World) => {
  const c = s.tower.at(-1)?.cx ?? (w.back.l + w.back.r) / 2;
  return towerToWorld(towerFrame(s, w), c, towerTop(s, w, c)).x;
};

/** Sichtbare Körpermitte eines Pakets, das um seine obere Mitte (x, y) um rot gedreht hängt. */
export const bodyCentre = (x: number, y: number, rot: number, w: number) => {
  const d = VC * hOf(w);
  return { x: x - Math.sin(rot) * d, y: y + Math.cos(rot) * d };
};
/** Unterkante Mitte des fallenden Pakets (Welt) – dreht mit dem Paket um dessen Körpermitte. */
export const dropContactPoint = (s: State) => {
  const d = (VB - VC) * hOf(s.cur.w);
  return { x: s.drop.x - Math.sin(s.drop.rot) * d, y: s.drop.y + Math.cos(s.drop.rot) * d };
};
/**
 * Massgeblicher Kontakt: Unterkante des fallenden Pakets in Turm-Koordinaten und Abstand zur Auflage
 * (gap > 0: noch darüber). Kollision, Wertung und Vorhersage benutzen nur diese Funktion.
 */
export function contact(s: State, w: World) {
  const p = dropContactPoint(s);
  const q = worldToTower(towerFrame(s, w), p.x, p.y);
  return { x: q.x, y: q.y, gap: surfaceY(s, w, q.x) - q.y };
}

// ---------- Zustandsübergänge ----------
function lose(s: State, why: string, ev: Events) {
  s.lives -= 1;
  s.perfectStreak = 0;
  ev.toast?.(why, 195, 300, "bad");
  if (s.lives <= 0 && !s.over) {
    s.over = true;
    ev.gameOver?.(s.score);
  }
}

function resetDelivery(s: State) {
  s.tower = [];
  s.risk = 0;
  s.lean = 0;
  s.warning = false;
  s.tipped = [];
  s.tipLevel = -1;
  s.cur = { w: START_W };
  s.pieces = [];
  s.pieceN = 0;
  s.shedAt = Infinity;
  s.goneAt = 0;
}

/**
 * Stoss auf den Wal: er sinkt kurz ein und kippt zur getroffenen Seite (dx = Treffpunkt − Walmitte, 0 = mittig).
 * Wirkt auf die Geschwindigkeit der Feder – die Lage bleibt stetig.
 */
const react = (s: State, amp: number, dx = 0) => {
  s.reactVy += 70 * amp;
  s.reactVa += 0.45 * amp * Math.sign(dx);
};
/** Gedämpfte Schwingung exakt (geschlossene Lösung) – unabhängig von der Schrittweite. */
function spring(x: number, v: number, h: number) {
  const a = REACT_ZETA * REACT_W0,
    wd = REACT_W0 * Math.sqrt(1 - REACT_ZETA * REACT_ZETA);
  const e = Math.exp(-a * h),
    c = Math.cos(wd * h),
    sn = Math.sin(wd * h);
  return {
    x: e * (x * c + ((v + a * x) / wd) * sn),
    v: e * (v * c - ((REACT_W0 * REACT_W0 * x + a * v) / wd) * sn),
  };
}
function stepReaction(s: State, h: number) {
  const y = spring(s.reactY, s.reactVy, h),
    a = spring(s.reactA, s.reactVa, h);
  s.reactY = y.x;
  s.reactVy = y.v;
  s.reactA = a.x;
  s.reactVa = a.v;
}

/**
 * Tippen/Leertaste: erstes Tippen startet, danach fällt das Paket – mit dem Winkel, den es am Seil hatte.
 * Rückgabe false = ignoriert (Spiel vorbei oder kein hängendes Paket).
 */
export function tap(s: State, w: World, ev: Events = {}): boolean {
  if (s.over || s.mode !== "swing") return false;
  if (!s.started) {
    s.started = true;
    return true;
  }
  const h = hanging(s, w);
  const r = hangingRot(h.a);
  const c = bodyCentre(h.x, h.y - s.cam - w.shift, r, s.cur.w); // Bühne → Welt; gleiche Lage wie am Seil
  s.mode = "drop";
  ev.sfx?.("drop");
  s.drop = { x: c.x, y: c.y, vy: 0, rot: r, fx: targetWorldX(s, w) };
  return true;
}

/** Weltposition der Körpermitte von Turm-Paket i. */
function blockCentre(s: State, w: World, i: number) {
  const bottom = s.baseY - i * slotH(START_W);
  return towerToWorld(towerFrame(s, w), s.tower[i]!.cx, bottom - (VB - VC) * hOf(START_W));
}

/** Turm-Paket i als Trümmer (Weltposition der Körpermitte, aktuelle Neigung). */
function blockToPiece(s: State, w: World, i: number): Piece {
  const f = towerFrame(s, w);
  const c = blockCentre(s, w, i);
  return {
    x: c.x,
    y: c.y,
    w: START_W,
    vx: 0,
    vy: 0,
    rot: f.a + f.lean,
    vr: 0,
    n: s.pieceN++,
    flicked: false,
    lag: s.eventAt,
  };
}

/** Fehler-Sequenz beginnen (Herz ist schon abgezogen): Restturm rutscht nach SHED_DELAY ab. */
function startSequence(s: State, dir: number) {
  s.mode = "topple";
  s.anim = 0;
  s.toppleDir = dir;
  s.shedAt = SHED_DELAY;
  s.goneAt = 0;
}

function collapse(s: State, w: World, level: number, direction: number, ev: Events) {
  const BACK = w.back;
  ev.sfx?.("wobble");
  s.tipLevel = level;
  s.tipY = s.baseY - level * slotH(START_W);
  s.tipX = s.tower[level - 1]?.cx ?? (BACK.l + BACK.r) / 2;
  // Abgeknickter Teil kippt als Ganzes um die Kante der Ebene darunter: Startgeschwindigkeit = Drehung um diesen Punkt.
  const f = towerFrame(s, w);
  const edgeX =
    level > 0 ? s.tipX + (direction * START_W * VIS) / 2 : direction > 0 ? BACK.r : BACK.l;
  tipOver(s, w, level, towerToWorld(f, edgeX, s.tipY), direction * 1.6);
  startSequence(s, direction);
  react(s, 1);
  lose(s, "Der Turm kippt!", ev);
}

function checkStability(s: State, w: World, h: number, ev: Events) {
  const BACK = w.back;
  const raw = stability(s.tower, BACK, 0);
  // Progressive lean above 55% of the support margin; later waves add stronger motion.
  const wobble = Math.max(0, raw.risk - 0.55) * 0.14 + heightWobble(s.tower.length, s.delivery);
  const target = Math.sin(s.t * 3.4) * wobble + s.gust * 0.03 * Math.min(1, s.tower.length / 4);
  s.lean += (target - s.lean) * ease(K_LEAN, h);
  const state = stability(s.tower, BACK, clampTilt(rot(s) + s.lean, raw.risk));
  s.risk = state.risk;
  if (state.risk > 0.78 && !s.warning) {
    ev.sfx?.("wobble");
    ev.toast?.("Wackelig!", 195, 300, "bad");
    s.warning = true;
  }
  if (state.risk < 0.65) s.warning = false;
  if (state.level >= 0) collapse(s, w, state.level, state.direction, ev);
}

/** Landung bei Turm-x cx (aus `contact`): werten, stapeln oder als Fehlwurf abgeben. */
function land(s: State, w: World, cx: number, rnd: Random, ev: Events) {
  const BACK = w.back;
  const top = s.tower.at(-1);
  const support = top ? { l: top.cx - (START_W * VIS) / 2, r: top.cx + (START_W * VIS) / 2 } : BACK;
  const hit = landing(cx, support);
  if (!hit.supported) {
    // Daneben: kippt über die Kante nach aussen; trifft es den Wal, schubst er es ins Wasser (siehe stepPieces).
    const dir = cx < (support.l + support.r) / 2 ? -1 : 1;
    s.pieces.push({
      x: s.drop.x,
      y: s.drop.y,
      w: START_W,
      vx: dir * 90,
      vy: -40,
      rot: s.drop.rot,
      vr: dir * 4,
      n: s.pieceN++,
      flicked: false,
      lag: s.eventAt,
    });
    startSequence(s, dir);
    react(s, 0.4);
    lose(s, "Daneben!", ev);
    return;
  }
  if (!top) s.baseY = finY(w, cx);
  const y = towerTop(s, w) - hOf(START_W);
  s.tower.push({ cx, w: START_W }); // Ganzes Bild, gleiche Grösse, tatsächliche Landemitte.
  s.score += hit.points;
  ev.sfx?.("land");
  if (hit.perfect) {
    ev.sfx?.("perfect");
    ev.toast?.(`Perfekt! +${POINTS_PERFECT}`, cx, y + s.cam + w.shift - 30);
    for (let i = 0; i < 6; i++)
      s.sparkles.push({
        x: cx + rndIn(rnd.deco, -40, 40),
        y: y + rndIn(rnd.deco, -20, 40),
        t: rndIn(rnd.deco, 0.6, 1),
      });
  } else ev.toast?.(`+${hit.points}`, cx, y + s.cam + w.shift - 20);
  s.cur = { w: START_W };
  checkStability(s, w, 0, ev);
  if (s.mode === "topple") return;
  s.perfectStreak = nextPerfectStreak(s.perfectStreak, hit.perfect);
  const heart = seriesReward(s.perfectStreak, HEART_TARGETS.geschenkturm, s.lives);
  if (heart.earned) {
    s.lives = heart.lives;
    s.score += heart.bonus;
    ev.toast?.(heart.bonus ? "Herzen voll +20" : "+1 Herz", 195, 300);
  }
  if (s.tower.length >= perDelivery(s)) {
    const bonus = deliveryBonus(s.delivery);
    s.score += bonus;
    ev.sfx?.("delivery");
    ev.toast?.(`Lieferung komplett! +${bonus}`, 195, 260);
    s.mode = "leave";
    s.anim = 0;
    return;
  }
  s.mode = "swing";
}

type DropStart = { tPrev: number; x0: number; fx0: number; y0: number; v0: number; r0: number };
/**
 * Fallendes Paket zur Zeit tPrev + τ (auch für die genaue Kontaktsuche). Seitlich folgt es dem Schaukeln der
 * Turmspitze: Was beim Loslassen sichtbar übereinander stand, landet übereinander (Fairness: gewertet wird, was man sieht).
 */
function dropAt(s: State, w: World, d: DropStart, tau: number) {
  const g = w.gravity;
  s.t = d.tPrev + tau;
  s.drop.y = d.y0 + d.v0 * tau + 0.5 * g * tau * tau;
  s.drop.vy = d.v0 + g * tau;
  const f = towerFrame(s, w);
  s.drop.rot = d.r0 + (f.a + f.lean - d.r0) * ease(K_DROP_ROT, tau);
  s.drop.fx = targetWorldX(s, w);
  s.drop.x = d.x0 + s.drop.fx - d.fx0;
}

function stepDrop(s: State, w: World, h: number, rnd: Random, ev: Events) {
  const d: DropStart = {
    tPrev: s.t - h,
    x0: s.drop.x,
    fx0: s.drop.fx,
    y0: s.drop.y,
    v0: s.drop.vy,
    r0: s.drop.rot,
  };
  const tPrev = d.tPrev;
  dropAt(s, w, d, h);
  if (contact(s, w).gap > 0) return;
  // Kontakt innerhalb des Teilschritts: Zeitpunkt halbieren, bis die Unterkante die Auflage genau berührt.
  let lo = 0,
    hi = h;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    dropAt(s, w, d, mid);
    if (contact(s, w).gap > 0) lo = mid;
    else hi = mid;
  }
  dropAt(s, w, d, hi);
  const c = contact(s, w);
  s.drop.y -= Math.max(0, -c.gap); // Rest-Überlappung (< 1e-6 px) ausgleichen
  s.eventAt = hi;
  land(s, w, c.x, rnd, ev);
  s.t = tPrev + h;
  // Rest des Teilschritts gehört schon zum nächsten Abschnitt (genaue Zeit, unabhängig von der Bildrate).
  const rest = h - hi;
  if (s.mode === "swing") s.phase += omega(s) * rest;
  else if (s.mode === "topple" || s.mode === "leave") s.anim += rest;
}

/**
 * Bogen vom Punkt (x, y) ins Wasser bei tx: kürzeste Flugzeit, bei der das ganze Paket (Mitte und beide unteren Ecken)
 * überall mindestens FLICK_CLEAR px über der Walkontur bleibt – so fliegt nichts durch den Wal.
 */
function flickVelocity(w: World, f: Frame, x: number, y: number, tx: number) {
  let best = { vx: 0, vy: 0 },
    bestOverlap = Infinity;
  for (let T = 0.7; T <= 1.3 + 1e-9; T += 0.05) {
    const vx = (tx - x) / T,
      vy = (WATER_Y - y - 0.5 * PIECE_G * T * T) / T;
    let overlap = 0;
    // die ersten 0.12 s hebt das Paket erst von der Kontaktstelle ab – dort zählt nur der weitere Weg
    for (let i = 1; i <= 48; i++) {
      const t = (T * i) / 48;
      if (t < 0.12) continue;
      const px = x + vx * t,
        py = y + vy * t + 0.5 * PIECE_G * t * t;
      for (const ox of [-30, 0, 30]) {
        const q = worldToWhale(f, px + ox, py);
        const top = whaleTopY(w, q.x);
        if (top != null) overlap = Math.max(overlap, q.y + PIECE_R - (top - FLICK_CLEAR));
      }
    }
    if (overlap <= 0) return { vx, vy };
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      best = { vx, vy };
    }
  }
  return best;
}

/** Trümmer: Schwerkraft, Aufprall auf der Walkontur (Wal zuckt und schubst ins Wasser links), Spritzer im Wasser. */
function stepPieces(s: State, w: World, h: number, ev: Events) {
  const f = towerFrame(s, w);
  const kept: Piece[] = [];
  for (const p of s.pieces) {
    const hh = h - p.lag,
      y0 = p.y,
      v0 = p.vy;
    p.lag = 0;
    p.vy += PIECE_G * hh;
    p.x += p.vx * hh;
    p.y += p.vy * hh - 0.5 * PIECE_G * hh * hh;
    p.rot += p.vr * hh;
    if (p.y >= WATER_Y) {
      // genauer Eintauchzeitpunkt (Lösung der Fallgleichung) → Spritzer an der richtigen Stelle, Sequenzende exakt
      const tau = (-v0 + Math.sqrt(Math.max(0, v0 * v0 + 2 * PIECE_G * (WATER_Y - y0)))) / PIECE_G;
      const late = Math.max(0, hh - tau);
      s.splashes.push({ x: p.x - p.vx * late, t: 0.6 - late });
      ev.sfx?.("splash");
      if (s.mode === "topple") s.goneAt = Math.max(s.goneAt, s.anim - late);
      continue;
    }
    kept.push(p);
    if (p.flicked) continue;
    const q = worldToWhale(f, p.x, p.y);
    const top = whaleTopY(w, q.x);
    if (top == null || q.y + PIECE_R < top) continue;
    // Aufprall: Wal zuckt und schubst das Paket in einem Bogen über den Schwanz ins Wasser (nie durch den Wal).
    p.flicked = true;
    const back = worldToWhale(f, p.x, p.y);
    const lifted = whaleToWorld(f, back.x, top - PIECE_R);
    p.x = lifted.x;
    p.y = lifted.y;
    const v = flickVelocity(w, f, p.x, p.y, FLICK_X[p.n % FLICK_X.length]!);
    p.vx = v.vx;
    p.vy = v.vy;
    p.vr = -6;
    react(s, 0.8, p.x - f.ox);
    ev.sfx?.("bounce");
  }
  s.pieces = kept;
}

/** Fehler-Sequenz: Restturm von oben abrutschen lassen, Ende erst, wenn alles im Wasser ist. */
/**
 * Teil des Turms ab Ebene `from` kippt als Ganzes um einen Drehpunkt (Welt), höchstens mit Drehrate om (rad/s).
 * Bei hohen Türmen langsamer, damit auch das oberste Paket im sichtbaren Bild landet: links im Wasser (x ≈ 40)
 * bzw. rechts auf dem Wal (x ≈ 330), der es dann ins Wasser schubst.
 */
function tipOver(s: State, w: World, from: number, pivot: { x: number; y: number }, om: number) {
  const top = s.tower.length - 1;
  if (top >= from) {
    const p = blockCentre(s, w, top);
    const rise = Math.max(1, pivot.y - p.y);
    const fall = Math.sqrt((2 * Math.max(1, WATER_Y - p.y)) / PIECE_G);
    const room = om < 0 ? p.x - 40 : 330 - p.x;
    om = Math.sign(om) * Math.min(Math.abs(om), Math.max(0.2, room) / (rise * fall));
  }
  for (let i = from; i < s.tower.length; i++) {
    const p = blockToPiece(s, w, i);
    p.vx = -om * (p.y - pivot.y);
    p.vy = om * (p.x - pivot.x);
    p.vr = om;
    s.pieces.push(p);
  }
  s.tower.splice(from);
}

function stepSequence(s: State, w: World, h: number) {
  const a0 = s.anim;
  s.anim += h;
  if (s.tower.length && s.anim >= s.shedAt) {
    // Restturm kippt als Ganzes über die linke Flossenkante ins offene Wasser; was den Wal streift, schubst er weg.
    s.eventAt = Math.max(0, s.shedAt - a0);
    const f = towerFrame(s, w);
    tipOver(s, w, 0, towerToWorld(f, w.back.l, s.baseY), SHED_SPIN);
    s.shedAt = Infinity;
    react(s, 0.6);
  }
  s.eventAt = 0;
}

/** Sequenz fertig, sobald alles im Wasser ist (frühestens nach der Mindestdauer); Restzeit gehört schon zum Pendeln. */
function finishSequence(s: State, ev: Events) {
  if (s.mode !== "topple") return;
  const minT = s.tipLevel >= 0 ? COLLAPSE_MIN : MISS_MIN;
  const empty = !s.tower.length && !s.pieces.length;
  const doneAt = empty ? Math.max(minT, s.goneAt) : SEQUENCE_CAP;
  if (s.anim < doneAt) return;
  const rest = s.anim - doneAt;
  resetDelivery(s);
  s.mode = "swing";
  s.phase += omega(s) * rest;
  if (s.over) ev.roundEnd?.(s.score);
}

function step(s: State, w: World, h: number, rnd: Random, ev: Events) {
  s.t += h;
  s.eventAt = 0;
  if (s.started) {
    w.anchor.x = w.anchorHome.x + trolleyOffset(s.delivery, s.t);
    let gustStarted = false;
    if (gustsActive(s.delivery)) {
      s.nextGust -= h;
      if (s.nextGust <= 0) {
        const over = -s.nextGust; // Böe begann schon so viele Sekunden vor Schrittende
        s.gustT = GUST_DURATION - over;
        ev.sfx?.("gust");
        s.gustDir = rnd.game() < 0.5 ? -1 : 1;
        s.nextGust = GUST_DURATION + nextGustIn(rnd.game) - over;
        gustStarted = true;
      }
    }
    if (!gustStarted) s.gustT = Math.max(0, s.gustT - h);
    const g = s.gustT > 0 ? s.gustDir * Math.sin((Math.PI * s.gustT) / GUST_DURATION) : 0;
    s.gust += (g - s.gust) * ease(K_GUST, h);
  }
  stepReaction(s, h);
  for (const c of s.clouds) {
    c.x -= c.v * h;
    if (c.x < -200) c.x = W + rndIn(rnd.deco, 20, 120);
  }
  const camTarget = Math.max(0, towerScreenTop(w) - towerTop(s, w) - w.shift);
  s.cam += (camTarget - s.cam) * ease(K_CAM, h);
  s.ropeL = s.ropeL ? s.ropeL + (ropeTarget(s, w) - s.ropeL) * ease(K_ROPE, h) : ropeTarget(s, w);
  if (s.mode === "swing") s.phase += (s.started ? omega(s) : omega(s) * 0.5) * h;

  if (s.mode === "drop") stepDrop(s, w, h, rnd, ev);
  else if (s.mode === "topple") stepSequence(s, w, h);
  else if (s.mode === "leave") {
    s.anim += h;
    s.whaleDx = Math.pow(Math.max(0, s.anim - 0.4), 2) * 260;
    if (s.anim > LEAVE_T) {
      const over = s.anim - LEAVE_T; // genau: Wal war schon so lange auf dem Rückweg
      resetDelivery(s);
      s.delivery += 1;
      s.mode = "return";
      s.whaleDx = -420;
      s.anim = 0;
      returnStep(s, over);
    }
  } else if (s.mode === "return") returnStep(s, h);

  // Spritzer altern vor dem Entstehen neuer (die bekommen ihr genaues Alter beim Eintauchen).
  for (const sp of s.splashes) sp.t -= h;
  s.splashes = s.splashes.filter((sp) => sp.t > 0);
  stepPieces(s, w, h, ev);
  s.eventAt = 0;
  finishSequence(s, ev);
  for (const sp of s.sparkles) {
    sp.t -= h;
    sp.y -= 30 * h;
  }
  if (s.started && s.tower.length && (s.mode === "swing" || s.mode === "drop"))
    checkStability(s, w, h, ev);
  s.sparkles = s.sparkles.filter((sp) => sp.t > 0);
}

/** Abfahrt dauert bis whaleDx = 420 (0.4 s Anlauf + Parabel). */
const LEAVE_T = 0.4 + Math.sqrt(420 / 260);
/** Rückkehr: 300 px/s; Ankunft genau, Restzeit gehört zum Pendeln. */
function returnStep(s: State, h: number) {
  s.whaleDx += 300 * h;
  if (s.whaleDx >= 0) {
    const over = s.whaleDx / 300;
    s.whaleDx = 0;
    s.mode = "swing";
    s.phase += omega(s) * over;
  }
}

/** Abstand Unterkante ↔ Auflage, wenn τ Sekunden nach dem aktuellen Stand vergangen wären (ändert nichts). */
function gapAfter(s: State, w: World, tau: number) {
  const keep = {
    t: s.t,
    drop: { ...s.drop },
    y: s.reactY,
    vy: s.reactVy,
    a: s.reactA,
    va: s.reactVa,
  };
  const d: DropStart = {
    tPrev: s.t,
    x0: s.drop.x,
    fx0: s.drop.fx,
    y0: s.drop.y,
    v0: s.drop.vy,
    r0: s.drop.rot,
  };
  stepReaction(s, tau);
  dropAt(s, w, d, tau);
  const gap = contact(s, w).gap;
  s.t = keep.t;
  s.drop = keep.drop;
  s.reactY = keep.y;
  s.reactVy = keep.vy;
  s.reactA = keep.a;
  s.reactVa = keep.va;
  return gap;
}

/**
 * Zeit bis zum nächsten Ereignis innerhalb von h (Landung, Abrutschen, Spritzer, Sequenzende, Abfahrt/Ankunft, Böe).
 * Der Teilschritt endet genau dort: alles läuft bis zum Ereignis und danach mit den neuen Zielen weiter.
 */
function nextEventIn(s: State, w: World, h: number) {
  let t = h;
  const at = (x: number) => {
    if (x > 1e-9 && x < t) t = x;
  };
  if (s.started && gustsActive(s.delivery)) at(s.nextGust);
  if (s.mode === "drop" && gapAfter(s, w, h) <= 0) {
    let lo = 0,
      hi = h;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (gapAfter(s, w, mid) > 0) lo = mid;
      else hi = mid;
    }
    at(hi);
  } else if (s.mode === "leave") at(LEAVE_T - s.anim);
  else if (s.mode === "return") at(-s.whaleDx / 300);
  else if (s.mode === "topple") {
    if (s.tower.length) at(s.shedAt - s.anim);
    at((s.tipLevel >= 0 ? COLLAPSE_MIN : MISS_MIN) - s.anim);
  }
  for (const p of s.pieces) {
    const d = p.vy * p.vy + 2 * PIECE_G * (WATER_Y - p.y);
    if (d >= 0) at((-p.vy + Math.sqrt(d)) / PIECE_G);
  }
  return t;
}

/**
 * Spielzeit um dt (s) fortschreiben – in Teilschritten ≤ SUBSTEP, die genau an Ereignissen enden.
 * So hängt das Ergebnis nicht von der Bildrate ab. Nach dem Spielende läuft nur noch die Abschluss-Sequenz.
 */
export function update(s: State, w: World, dt: number, rnd: Random, ev: Events = {}) {
  let left = Math.min(Math.max(0, dt), 0.1);
  while (left > 1e-12) {
    const h = nextEventIn(s, w, Math.min(SUBSTEP, left));
    left -= h;
    step(s, w, h, rnd, ev);
  }
}

/** Läuft nach dem Spielende noch etwas (Abschluss-Sequenz)? Die Route rechnet nur dann weiter. */
export const isRunning = (s: State) => !s.over || s.mode === "topple";

/** HUD: Pakete der laufenden Lieferung (während der Rückkehr 0). */
export const hudCount = (s: State) => (s.mode === "return" ? 0 : s.tower.length);
