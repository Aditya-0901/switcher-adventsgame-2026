/**
 * Farbenlager – Spielablauf ohne Darstellung: Band, Produkte, Kisten-Farben, Farbwechsel, Falle, Punkte, Serie, Herzen.
 * Läuft im Spiel (spiel.farbenlager.tsx), in Tests und in der Simulation gleich. Regeln und Zahlen aus
 * farbenlager.config.ts (unverändert); Effekte und Klänge hängen über Ereignisse an und verändern den Zustand nie.
 */
import type { Asset } from "./assets";
import { HEART_TARGETS, seriesReward } from "./heart-series";
import {
  BELT,
  LATE_COLOR_T,
  POINTS_CORRECT,
  POINTS_PASS,
  POSES,
  TRAP_HINT_SECONDS,
  bandSpeed,
  colorById,
  falseLabelPositions,
  hasBox,
  isLabelTrapMistake,
  makeLabels,
  multiplier,
  nextChangeIn,
  passShare,
  productPool,
  shuffleAssign,
  spawnGap,
  warnDuration,
  type Assign,
  type Pos,
} from "./farbenlager.config";
import { BAND_REF } from "./viewport";

/** Produktbreite auf dem Band (Referenz-px) wie bisher. */
export const PW = 72;
/**
 * Sortierzone: untere 38 % des Bands (Referenz-y ab hier, gemessen an der Produktmitte).
 * Produkte, die beim Ansagen eines Farbwechsels schon hier sind, werden noch nach der alten Zuordnung beurteilt.
 */
export const ZONE_Y = BAND_REF.y + BAND_REF.h * 0.62;
/** Feste Teilschritte: gleiche Bewegung bei jeder Bildrate. */
export const SUBSTEP = 1 / 120;

export type Item = { id: number; asset: Asset; color: string; y: number; h: number };
export type LoseWhy = "wrong" | "trap" | "missed" | "pass";
export type Notice = "faster" | "newColors" | "noWarning" | "maxSpeed";

export type State = {
  t: number;
  scroll: number;
  score: number;
  lives: number;
  streak: number;
  over: boolean;
  overT: number;
  assign: Assign;
  labels: Assign;
  items: Item[];
  nextSpawn: number;
  untilChange: number;
  changes: number;
  /** Angekündigter Wechsel: Restwarnzeit, neue Zuordnung, betroffene Kisten, geschützte Produkte (alte Zuordnung). */
  warn: number;
  pending: Assign | null;
  affected: Pos[];
  protect: number[];
  trapSeen: boolean;
  trapPause: number;
  notified: Notice[];
  nextId: number;
};

export type Events = {
  /** Richtig einsortiert oder richtig durchgelassen: Punkte (inkl. Serie), Herz/Bonus nach 10 in Folge. */
  reward?: (r: {
    it: Item;
    pos: Pos | null;
    pts: number;
    mult: number;
    multUp: boolean;
    heart: boolean;
    bonus: number;
  }) => void;
  /** Herz verloren (Leben schon abgezogen); Text der Meldung wie bisher. */
  lose?: (l: {
    it: Item;
    pos: Pos | null;
    why: LoseWhy;
    text: string;
    trueColor: string | null;
    labelColor: string | null;
  }) => void;
  over?: () => void;
  /** Wechsel angekündigt (Warnung beginnt) bzw. ausgeführt (Kisten tauschen). */
  changeWarn?: (affected: Pos[]) => void;
  changeApply?: (affected: Pos[], from: Assign) => void;
  /** Erste Falle: Lernpause beginnt. */
  trapIntro?: (positions: Pos[]) => void;
  notice?: (n: Notice) => void;
};

export function createState(rnd: () => number = Math.random): State {
  const start: Assign = { left: "lavender", right: "petrol", down: "gris_chine" };
  return {
    t: 0,
    scroll: 0,
    score: 0,
    lives: 3,
    streak: 0,
    over: false,
    overT: 0,
    assign: { ...start },
    labels: { ...start },
    items: [],
    nextSpawn: 0,
    untilChange: nextChangeIn(0, 0, rnd),
    changes: 0,
    warn: 0,
    pending: null,
    affected: [],
    protect: [],
    trapSeen: false,
    trapPause: 0,
    notified: [],
    nextId: 1,
  };
}

const center = (it: Item) => it.y + it.h / 2;
export const onBand = (s: State) => s.items;
/** Text der Fehlermeldung wie bisher. */
const loseText = (why: LoseWhy, s: State, pos: Pos | null) =>
  why === "trap" && pos
    ? `Falsch – die Kiste ist ${colorById(s.assign[pos]).name}, nicht ${colorById(s.labels[pos]).name}`
    : why === "wrong"
      ? "Falsche Kiste!"
      : why === "pass"
        ? "Durchlaufen lassen!"
        : "Verpasst!";

function lose(s: State, it: Item, pos: Pos | null, why: LoseWhy, ev: Events) {
  if (s.over) return; // nach dem Spielende nichts mehr verarbeiten (z. B. zwei Teile im selben Frame)
  s.lives -= 1;
  s.streak = 0;
  ev.lose?.({
    it,
    pos,
    why,
    text: loseText(why, s, pos),
    trueColor: pos ? s.assign[pos] : null,
    labelColor: pos ? s.labels[pos] : null,
  });
  if (s.lives <= 0) {
    s.lives = 0;
    s.over = true;
    s.overT = 0;
    ev.over?.();
  }
}

function reward(s: State, it: Item, pos: Pos | null, base: number, ev: Events) {
  if (s.over) return;
  s.streak += 1;
  const mult = multiplier(s.streak);
  const pts = base * mult;
  s.score += pts;
  // Serie über richtige Aktionen inkl. richtig durchgelassener Teile (wie bisher): alle 10 ein Herz bzw. +20 bei vollen Herzen.
  const heart = seriesReward(s.streak, HEART_TARGETS.farbenlager, s.lives);
  if (heart.earned) {
    s.lives = heart.lives;
    s.score += heart.bonus;
  }
  ev.reward?.({
    it,
    pos,
    pts,
    mult,
    multUp: mult > multiplier(s.streak - 1),
    heart: heart.earned,
    bonus: heart.bonus,
  });
}

/** Falle zum ersten Mal sichtbar: kurze Lernpause (wie bisher 1.5 s). */
function noticeTrap(s: State, ev: Events) {
  if (s.trapSeen) return;
  const lying = falseLabelPositions(s.assign, s.labels);
  if (!lying.length) return;
  s.trapSeen = true;
  s.trapPause = TRAP_HINT_SECONDS;
  ev.trapIntro?.(lying);
}

function applyChange(s: State, rnd: () => number, ev: Events) {
  if (!s.pending) return;
  const from = s.assign;
  const affected = s.affected;
  s.assign = s.pending;
  s.labels = makeLabels(s.assign, s.score, rnd, s.t);
  s.pending = null;
  s.affected = [];
  s.protect = [];
  s.changes += 1;
  s.untilChange = nextChangeIn(s.changes, s.t, rnd);
  ev.changeApply?.(affected, from);
  noticeTrap(s, ev);
}

function afterResolve(s: State, rnd: () => number, ev: Events) {
  if (s.pending) return;
  s.untilChange -= 1;
  if (s.untilChange > 0) return;
  s.pending = shuffleAssign(s.assign, rnd, s.t);
  const pending = s.pending;
  s.affected = POSES.filter((p) => pending[p] !== s.assign[p]);
  s.warn = warnDuration(s.t);
  // Fairness: Teile, die schon in der Sortierzone sind, behalten die alte Zuordnung – die Kisten wechseln erst danach.
  s.protect = s.items.filter((i) => center(i) >= ZONE_Y).map((i) => i.id);
  ev.changeWarn?.(s.affected);
  if (s.warn <= 0 && !s.protect.length) applyChange(s, rnd, ev);
}

function resolved(s: State, it: Item) {
  s.items = s.items.filter((i) => i !== it);
  if (s.protect.length) s.protect = s.protect.filter((id) => id !== it.id);
}

/**
 * Teil in eine Kiste wischen (Spieler). Beurteilt wird immer nach der Zuordnung, die die Kisten gerade zeigen.
 * Liefert, ob es richtig war (null = kein Teil / Spiel vorbei / Lernpause).
 */
export function sortItem(
  s: State,
  it: Item | null,
  pos: Pos,
  rnd: () => number,
  ev: Events = {},
): boolean | null {
  if (!it || s.over || s.trapPause > 0 || !s.items.includes(it)) return null;
  resolved(s, it);
  const ok = s.assign[pos] === it.color;
  if (ok) reward(s, it, pos, POINTS_CORRECT, ev);
  else
    lose(
      s,
      it,
      pos,
      isLabelTrapMistake(s.assign, s.labels, pos, it.color)
        ? "trap"
        : hasBox(s.assign, it.color)
          ? "wrong"
          : "pass",
      ev,
    );
  afterResolve(s, rnd, ev);
  return ok;
}

/** Lernpause der Falle vorzeitig beenden (Tippen/Taste). */
export function dismissTrap(s: State) {
  if (s.trapPause <= 0) return false;
  s.trapPause = 0;
  return true;
}

/** Spielzeit dt (s) fortschreiben, in festen Teilschritten. */
export function stepGame(s: State, dt: number, rnd: () => number, ev: Events = {}) {
  let left = Math.min(dt, 0.1);
  while (left > 1e-9) {
    const h = Math.min(SUBSTEP, left);
    left -= h;
    if (s.over) {
      s.overT += h;
      continue;
    }
    noticeTrap(s, ev);
    if (s.trapPause > 0) {
      s.trapPause = Math.max(0, s.trapPause - h);
      continue;
    }
    step(s, h, rnd, ev);
  }
}

function notify(s: State, n: Notice, ev: Events) {
  if (s.notified.includes(n) && n !== "faster") return;
  s.notified.push(n);
  ev.notice?.(n);
}

function step(s: State, dt: number, rnd: () => number, ev: Events) {
  const before = s.t;
  s.t += dt;
  // Sinnvolle Ansagen statt «Schneller!» alle 10 s: neue Farben, keine Vorwarnung mehr, spürbar schneller, Höchsttempo.
  const crossed = (at: number) => before < at && s.t >= at;
  if (crossed(LATE_COLOR_T)) notify(s, "newColors", ev);
  if (crossed(60)) notify(s, "noWarning", ev);
  if (crossed(90)) notify(s, "faster", ev);
  const v = bandSpeed(s.t);
  if (v >= BELT.maxSpeed && bandSpeed(before) < BELT.maxSpeed) notify(s, "maxSpeed", ev);
  s.scroll += v * dt;

  if (s.pending) {
    s.warn -= dt;
    if (s.warn <= 0 && !s.protect.length) applyChange(s, rnd, ev);
  }

  s.nextSpawn -= v * dt;
  if (s.nextSpawn <= 0) {
    const pass = rnd() < passShare(s.t);
    const pool = productPool(s.assign, s.t, pass);
    const p = pool[Math.floor(rnd() * pool.length)];
    if (p) {
      const h = (PW * p.asset.h) / p.asset.w;
      s.items.push({ id: s.nextId++, asset: p.asset, color: p.color, h, y: BAND_REF.y - h + 10 });
      s.nextSpawn = h + spawnGap(s.t, rnd);
    } else s.nextSpawn = 20; // leerer Pool (sollte nie passieren): kurz später erneut versuchen, Band läuft weiter
  }

  for (const it of [...s.items]) {
    it.y += v * dt;
    if (it.y + it.h * 0.6 <= BAND_REF.y + BAND_REF.h) continue;
    // Am Bandende: Teile ohne passende Kiste waren richtig durchgelassen, alle anderen sind verpasst.
    resolved(s, it);
    if (hasBox(s.assign, it.color)) lose(s, it, null, "missed", ev);
    else reward(s, it, null, POINTS_PASS, ev);
    afterResolve(s, rnd, ev);
    if (s.over) break;
  }
}
