/**
 * Geschenkturm-Bot: spielt den echten Spielkern (geschenkturm.core.ts) – keine nachgebauten Regeln.
 *
 * Zwei Spielweisen:
 * - "oracle": rechnet auf einer Kopie des Spielstands voraus und tippt, sobald die vorhergesagte Landung genau sitzt
 *   (zeigt, was die Regeln zulassen; für Regel- und Dauerlauf-Tests).
 * - "human": Mensch-Modell für Fairness und Gutschein-Kalibrierung. Sieht nur, was auf dem Bildschirm ist: das hängende
 *   Paket und die sichtbare Turmspitze. Will loslassen, wenn beide übereinander stehen (ohne das Schaukeln während des
 *   Falls vorherzusehen), mit normalverteiltem Zeitfehler σ (ms), und tippt im nächsten 60-fps-Bild.
 */
import {
  applyFinSupport,
  bodyCentre,
  applyLayout,
  createState,
  createWorld,
  forkRandom,
  hangingRot,
  hanging,
  randomFor,
  seededRng,
  tap,
  targetWorldX,
  update,
  type Events,
  type SeededRandom,
  type SeededRng,
  type State,
  type World,
} from "@/game/geschenkturm.core";
import { geschenkturmLayout, stageDims } from "@/game/viewport";
import { GESCHENKTURM_FIN } from "@/sim/geschenkturm-fin";

/** Welt wie im Browser: Layout der Bühnenhöhe H, vermessene Walkontur. */
export function botWorld(H = 844): World {
  const w = createWorld();
  applyLayout(w, geschenkturmLayout(stageDims("geschenkturm", H)));
  applyFinSupport(w, GESCHENKTURM_FIN);
  return w;
}

const clone = <T>(x: T): T => structuredClone(x);

/** Mitte der aktuellen Auflage (oberstes Paket bzw. Flosse) in Turm-Koordinaten. */
export const supportCentre = (s: State, w: World) =>
  s.tower.at(-1)?.cx ?? (w.back.l + w.back.r) / 2;

/** side: bei "miss" die Seite, über die das Paket abkippt (−1 links, +1 rechts). */
export type Prediction = {
  kind: "perfect" | "ok" | "miss";
  cx: number;
  offset: number;
  side: number;
};

/** Was passiert, wenn jetzt getippt wird? Rechnet auf Kopien (Spielstand, Welt, Zufall) bis zur Landung. */
export function predictDrop(s: State, w: World, rnd: SeededRandom, dt = 1 / 60): Prediction | null {
  if (s.over || s.mode !== "swing" || !s.started) return null;
  const cs = clone(s),
    cw = clone(w),
    cr = forkRandom(rnd);
  const centre = supportCentre(s, w);
  let out: Prediction | null = null;
  const ev: Events = {
    toast: (text, x) => {
      if (out) return;
      if (text === "Daneben!")
        out = {
          kind: "miss",
          cx: NaN,
          offset: Infinity,
          side: Math.sign(cs.pieces.at(-1)?.vx ?? 0),
        };
      else if (text.startsWith("Perfekt"))
        out = { kind: "perfect", cx: x, offset: x - centre, side: 0 };
      else if (/^\+\d+$/.test(text)) out = { kind: "ok", cx: x, offset: x - centre, side: 0 };
    },
  };
  tap(cs, cw, ev);
  for (let i = 0; i < 240 && cs.mode === "drop"; i++) update(cs, cw, dt, cr, ev);
  return out;
}

/** Was der Mensch sieht: Abstand (x) Mitte des hängenden Pakets ↔ sichtbare Mitte der Turmspitze/Flosse. */
export function visibleAimError(s: State, w: World) {
  const h = hanging(s, w);
  return bodyCentre(h.x, h.y, hangingRot(h.a), s.cur.w).x - targetWorldX(s, w);
}

/** Nächster Zeitpunkt (Spielzeit) frühestens nach `lead` s, an dem Paket und sichtbare Turmspitze übereinander stehen. */
export function nextAlignment(s: State, w: World, rnd: SeededRandom, lead: number): number | null {
  const cs = clone(s),
    cw = clone(w),
    cr = forkRandom(rnd);
  const h = 1 / 240;
  let prev = visibleAimError(cs, cw),
    prevT = cs.t;
  for (let i = 0; i < 240 * 6; i++) {
    update(cs, cw, h, cr);
    if (cs.mode !== "swing") return null;
    const e = visibleAimError(cs, cw);
    if (cs.t - s.t >= lead && prev !== 0 && Math.sign(e) !== Math.sign(prev))
      return prevT + (h * prev) / (prev - e);
    prev = e;
    prevT = cs.t;
  }
  return null;
}

export type BotOptions = {
  seed?: number;
  policy?: "oracle" | "human";
  /** oracle: tippen, sobald |vorhergesagte Abweichung| ≤ precision px (wächst um `patience` px je Sekunde Warten). */
  precision?: number;
  patience?: number;
  /** human: Zeitfehler (Standardabweichung, ms) und Vorlauf (s), ab dem ein Moment angepeilt wird. */
  sigmaMs?: number;
  lead?: number;
  /** Spielzeit-Grenze (s). */
  maxT?: number;
  /** Herzen nach jedem Schritt auffüllen (Dauerlauf-Tests). */
  immortal?: boolean;
  startDelivery?: number;
  /** Bis zu dieser Lieferung spielen, dann aufhören. */
  untilDelivery?: number;
  /** Bildzeit der Schleife (s) – Tippen wirkt erst im nächsten Bild. */
  dt?: number;
  H?: number;
};

export type BotResult = {
  s: State;
  seconds: number;
  landings: number;
  perfects: number;
  misses: number;
  collapses: number;
  deliveriesCompleted: number;
  heartRewards: number;
  maxPerfectStreak: number;
  maxTower: number;
  maxPieces: number;
  maxSplashes: number;
  maxSparkles: number;
  gameOverCalls: number;
  roundEndCalls: number;
  gustSeen: boolean;
  allFinite: boolean;
  /** |Landemitte − Auflagemitte| je Landung (px, Turm-Koordinaten). */
  offsets: number[];
  events: string[];
};

const gaussian = (r: SeededRng) =>
  Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r());

export function playBot(o: BotOptions = {}): BotResult {
  const dt = o.dt ?? 1 / 60,
    maxT = o.maxT ?? 600,
    precision = o.precision ?? 1.5,
    patience = o.patience ?? 1,
    policy = o.policy ?? "oracle",
    sigma = (o.sigmaMs ?? 30) / 1000,
    lead = o.lead ?? 0.35;
  const w = botWorld(o.H ?? 844);
  const rnd = randomFor(o.seed ?? 1);
  const human = seededRng(((o.seed ?? 1) * 7919 + 13) >>> 0);
  const s = createState(w, rnd);
  const r: BotResult = {
    s,
    seconds: 0,
    landings: 0,
    perfects: 0,
    misses: 0,
    collapses: 0,
    deliveriesCompleted: 0,
    heartRewards: 0,
    maxPerfectStreak: 0,
    maxTower: 0,
    maxPieces: 0,
    maxSplashes: 0,
    maxSparkles: 0,
    gameOverCalls: 0,
    roundEndCalls: 0,
    gustSeen: false,
    allFinite: true,
    offsets: [],
    events: [],
  };
  let centreAtDrop = 0;
  const ev: Events = {
    toast: (text, x) => {
      r.events.push(text);
      if (text.startsWith("Perfekt")) {
        r.perfects++;
        r.landings++;
        r.offsets.push(Math.abs(x - centreAtDrop));
      } else if (/^\+\d+$/.test(text)) {
        r.landings++;
        r.offsets.push(Math.abs(x - centreAtDrop));
      } else if (text === "Daneben!") r.misses++;
      else if (text === "Der Turm kippt!")
        r.collapses++; // Landung schon als Punkte-Meldung gezählt
      else if (text.startsWith("Lieferung komplett")) r.deliveriesCompleted++;
      else if (text === "+1 Herz" || text === "Herzen voll +20") r.heartRewards++;
    },
    gameOver: () => {
      r.gameOverCalls++;
    },
    roundEnd: () => {
      r.roundEndCalls++;
    },
  };
  const drop = () => {
    centreAtDrop = supportCentre(s, w);
    tap(s, w, ev);
  };
  tap(s, w, ev); // Start
  if (o.startDelivery) s.delivery = o.startDelivery;
  let waited = 0,
    releaseAt: number | null = null;
  while (s.t < maxT && (!s.over || s.mode === "topple")) {
    if (o.untilDelivery && s.delivery > o.untilDelivery) break;
    if (s.mode === "swing" && !s.over) {
      if (policy === "oracle") {
        const p = predictDrop(s, w, rnd, dt);
        waited += dt;
        if (p && p.kind !== "miss" && Math.abs(p.offset) <= precision + patience * waited) {
          drop();
          waited = 0;
        }
      } else {
        if (releaseAt === null) {
          const t = nextAlignment(s, w, rnd, lead);
          const err = Math.max(-3, Math.min(3, gaussian(human))) * sigma;
          releaseAt = t === null ? s.t + 1 : t + err;
        }
        if (s.t >= releaseAt) {
          drop();
          releaseAt = null;
        }
      }
    } else {
      waited = 0;
      releaseAt = null;
    }
    update(s, w, dt, rnd, ev);
    if (o.immortal && s.lives < 3) s.lives = 3;
    r.maxPerfectStreak = Math.max(r.maxPerfectStreak, s.perfectStreak);
    r.maxTower = Math.max(r.maxTower, s.tower.length);
    r.maxPieces = Math.max(r.maxPieces, s.pieces.length);
    r.maxSplashes = Math.max(r.maxSplashes, s.splashes.length);
    r.maxSparkles = Math.max(r.maxSparkles, s.sparkles.length);
    if (s.gustT > 0) r.gustSeen = true;
    const nums = [
      s.t,
      s.score,
      s.cam,
      s.lean,
      s.risk,
      s.phase,
      s.ropeL,
      s.gust,
      s.drop.y,
      s.drop.rot,
      s.whaleDx,
      w.anchor.x,
    ];
    for (const p of s.pieces) nums.push(p.x, p.y, p.rot);
    if (!nums.every(Number.isFinite)) r.allFinite = false;
  }
  r.seconds = s.t;
  return r;
}
