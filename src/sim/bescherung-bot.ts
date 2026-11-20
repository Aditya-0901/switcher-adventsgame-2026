/**
 * Bescherung-Bot: spielt den echten Spielkern (bescherung.core.ts) wie ein Mensch.
 * Sieht Haus, Kamin und Wind, zielt mit der Flugbahn-Formel des Kerns auf die Kaminmitte und verfehlt sie um einen
 * normalverteilten Fehler – gleiches Modell wie die Gutschein-Kalibrierung (src/sim/calibrate.ts: σ 25/16/9 px,
 * Reaktionszeit 1.6/1.2/0.9 s, Fehler wächst mit Wind und Tempo). Für Fairness- und Dauerlauf-Tests.
 */
import { houseSpeed, windAllowed } from "@/game/bescherung.config";
import {
  CHIMNEY_W,
  GRAV,
  LAUNCH,
  advance,
  chimney,
  createGame,
  descendTime,
  drainEvents,
  flightAt,
  houseRect,
  launchVel,
  seededRng,
  start,
  tryThrow,
  type BState,
  type Drag,
  type House,
} from "@/game/bescherung.core";

export type BotLevel = "avg" | "good" | "pro";
export const BOT_MODEL: Record<BotLevel, { sigma: number; rt: number }> = {
  avg: { sigma: 25, rt: 1.6 },
  good: { sigma: 16, rt: 1.2 },
  pro: { sigma: 9, rt: 0.9 },
};

/** Wisch (Welt-px), dessen Geschenk die Kaminmitte (+ offset px) beim Durchgang durch die Kaminoberkante trifft. */
export function aimAt(s: BState, h: House, offset = 0): Drag | null {
  const c = chimney(s.geo, h);
  const v = houseSpeed(s.t);
  for (const len of [120, 150, 95, 190]) {
    const err = (theta: number) => {
      const d: Drag = { sx: 0, sy: 0, x: len * Math.sin(theta), y: -len * Math.cos(theta) };
      const lv = launchVel(d);
      const tau = descendTime(lv.vy, c.y);
      if (tau === null) return null;
      const gx = flightAt(lv.vx, lv.vy, s.wind, tau).x;
      return { d, e: gx - (c.x + CHIMNEY_W / 2 - v * tau + offset) };
    };
    // nur Winkel, deren Wurf die Kaminhöhe überhaupt erreicht
    const speed =
      launchVel({ sx: 0, sy: 0, x: 0, y: -len }).len > 0
        ? -launchVel({ sx: 0, sy: 0, x: 0, y: -len }).vy
        : 0;
    const need = Math.sqrt(Math.max(0, 2 * GRAV * (LAUNCH.y - c.y)));
    if (speed <= need) continue;
    const thetaMax = Math.acos(need / speed) - 1e-6;
    let lo = -thetaMax,
      hi = thetaMax;
    let a = err(lo),
      b = err(hi);
    if (!a || !b || a.e > 0 || b.e < 0) continue;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      const m = err(mid);
      if (!m) break;
      if (m.e < 0) {
        lo = mid;
        a = m;
      } else {
        hi = mid;
        b = m;
      }
    }
    const best = Math.abs(a.e) < Math.abs(b.e) ? a : b;
    if (Math.abs(best.e) < 0.5) return best.d;
  }
  return null;
}

const gauss = (r: () => number) => {
  const u = Math.max(1e-12, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
};

export type BotResult = {
  s: BState;
  seconds: number;
  throws: number;
  delivered: number;
  missedHouses: number;
  maxGifts: number;
  maxHouses: number;
};

/**
 * Ein ganzes Spiel. `frameDt` = Bildrate der Simulation (Standard 60 Hz), `maxT` Abbruch (s).
 * `sigma`/`rt` überschreiben das Stufenmodell (z. B. sigma 0 = perfekter Werfer).
 */
export function playBot(opts: {
  seed: number;
  level?: BotLevel;
  sigma?: number;
  rt?: number;
  maxT?: number;
  frameDt?: number;
}): BotResult {
  const m = BOT_MODEL[opts.level ?? "good"];
  const sigma = opts.sigma ?? m.sigma;
  const rt = opts.rt ?? m.rt;
  const maxT = opts.maxT ?? 600;
  const frameDt = opts.frameDt ?? 1 / 60;
  const s = createGame(opts.seed);
  const r = seededRng(opts.seed ^ 0x68e31da4); // Spieler-Zufall, getrennt vom Spiel
  start(s);
  let ready = 0.6; // erster Wurf nach kurzem Hinsehen
  const pending = new Map<House, number>(); // Haus → erwartete Ankunft des eigenen Geschenks
  let throws = 0,
    missedHouses = 0,
    maxGifts = 0,
    maxHouses = 0;
  while (!s.over && s.t < maxT) {
    if (s.t >= ready) {
      const target = s.houses.find((h) => {
        if (h.delivered || h.missed) return false;
        const arrive = pending.get(h);
        if (arrive !== undefined && s.t < arrive + 0.15) return false;
        const cx = chimney(s.geo, h).x + CHIMNEY_W / 2;
        return cx > 110 && cx < 380 && houseRect(s.geo, h).x < 390;
      });
      if (target) {
        const v = houseSpeed(s.t);
        const windK = windAllowed(s.t) ? 0.3 + Math.min(0.7, (s.t - 60) / 120) : 0;
        const sd = sigma * (1 + windK) * (1 + Math.max(0, v - 52) / 100);
        const d = aimAt(s, target, sd > 0 ? gauss(r) * sd : 0);
        if (d && tryThrow(s, d)) {
          throws++;
          const lv = launchVel(d);
          pending.set(target, s.t + (descendTime(lv.vy, chimney(s.geo, target).y) ?? 1));
          ready = s.t + rt;
        } else ready = s.t + 0.1;
      } else ready = s.t + 0.05;
    }
    advance(s, frameDt);
    for (const e of drainEvents(s)) if (e.kind === "sfx" && e.name === "missed") missedHouses++;
    maxGifts = Math.max(maxGifts, s.gifts.length);
    maxHouses = Math.max(maxHouses, s.houses.length);
  }
  return { s, seconds: s.t, throws, delivered: s.delivered, missedHouses, maxGifts, maxHouses };
}
