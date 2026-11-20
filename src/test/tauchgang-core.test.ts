/**
 * Tauchgang – Spielablauf (tauchgang.core.ts) ohne Browser:
 * ein Hindernis = höchstens ein Herz, Unverwundbarkeit, faire Hai-Korridore, Spielende bei jeder Ursache,
 * gleiche Physik bei jeder Bildrate und lange Runden (30 min, drei Tag/Nacht-Zyklen) ohne Wachstum oder Fehler.
 */
import { describe, expect, it } from "vitest";
import { ASSETS } from "@/game/assets";
import {
  DAY_NIGHT,
  DIFFICULTY,
  FLOE_H,
  FLOE_TOP,
  FLOOR,
  RULES,
  SPAWN,
  SURF,
  WH,
  WHALE,
  WX,
} from "@/game/tauchgang.config";
import {
  corridorFree,
  createState,
  stepGame,
  type Env,
  type HitWhy,
  type State,
} from "@/game/tauchgang.core";
import { skyState } from "@/game/tauchgang.daynight";
import { SHAPE_MASKS, playBot, rng } from "@/sim/tauchgang-bot";

const env = (seed = 1): Env => ({ rnd: rng(seed), masks: SHAPE_MASKS, left: 0 });
/** Stillstehendes Wasser: ein Hindernis bleibt am Wal (schlimmster Fall für Dauerberührung). */
const still: Env = { ...env(), rules: { ...RULES, scrollSpeed: () => 0 } };
/** Zustand ohne Eis über dem Wal und ohne Spawns, damit nur das Testobjekt wirkt. */
const quiet = (): State => {
  const s = createState(rng(7));
  s.floes = [{ x: -2000, w: 100, bear: false }];
  s.floeEnd = 99999;
  s.nextRock = s.nextProduct = s.nextHeart = 1e9;
  s.nextShark = 1e9;
  return s;
};
const rock = (s: State, x: number) => {
  const a = ASSETS.tauchgang.fels[0];
  s.objs.push({ kind: "rock", x, y: FLOOR - a.h + 14, w: a.w, h: a.h, asset: a, vx: 0, phase: 0 });
};

describe("Treffer: fair und eindeutig", () => {
  it("ein Felsen kostet höchstens ein Herz, auch wenn der Wal 4 s daran liegen bleibt", () => {
    const s = quiet();
    s.y = WHALE.maxY;
    rock(s, WX - 40);
    let hits = 0;
    for (let i = 0; i < 240; i++) stepGame(s, 1 / 60, false, still, { hit: () => hits++ });
    expect(hits).toBe(1);
    expect(s.lives).toBe(2);
  });
  it("unter einer Scholle nach oben drücken: ein Herz, danach blockt das Eis nur", () => {
    const s = createState(rng(3));
    s.floes = [{ x: -100, w: 600, bear: false }];
    s.floeEnd = 99999;
    s.nextRock = s.nextProduct = s.nextHeart = s.nextShark = 1e9;
    s.y = FLOE_TOP + FLOE_H + WH / 2 + 2;
    const why: HitWhy[] = [];
    for (let i = 0; i < 240; i++) stepGame(s, 1 / 60, true, still, { hit: (w) => why.push(w) });
    expect(why).toEqual(["Autsch, Eis!"]);
    expect(s.lives).toBe(2);
  });
  it("zwei Hindernisse kurz nacheinander: das zweite trifft während der Unverwundbarkeit nicht", () => {
    const s = quiet();
    s.y = WHALE.maxY;
    rock(s, WX - 40);
    rock(s, WX + 30);
    let hits = 0;
    for (let i = 0; i < 30; i++) stepGame(s, 1 / 60, false, env(), { hit: () => hits++ });
    expect(hits).toBe(1);
  });
  it("Spielende genau einmal – bei jeder Ursache", () => {
    for (const cause of ["rock", "air"] as const) {
      const s = quiet();
      s.lives = 1;
      if (cause === "rock") {
        s.y = WHALE.maxY;
        rock(s, WX - 40);
      } else s.air = 0.001;
      let over = 0;
      for (let i = 0; i < 120; i++) stepGame(s, 1 / 60, false, env(), { over: () => over++ });
      expect(over).toBe(1);
      expect(s.over).toBe(true);
      expect(s.lives).toBe(0);
    }
  });
});

describe("Luft", () => {
  it("Luft leer während der Unverwundbarkeit: keine geschenkte Luft, das Herz geht nach Ablauf verloren", () => {
    const s = quiet();
    s.y = 500;
    s.invuln = 1;
    s.air = 0.0005;
    const hits: HitWhy[] = [];
    for (let i = 0; i < 30; i++)
      stepGame(s, 1 / 60, s.y > 500, env(), { hit: (w) => hits.push(w) }); // 0.5 s
    expect(hits).toEqual([]);
    expect(s.air).toBe(0); // früher: 0.5 ohne Herzverlust
    for (let i = 0; i < 60; i++)
      stepGame(s, 1 / 60, s.y > 500, env(), { hit: (w) => hits.push(w) }); // Unverwundbarkeit endet
    expect(hits).toEqual(["Keine Luft!"]);
    expect(s.lives).toBe(2);
    expect(s.air).toBeCloseTo(0.5, 1);
  });
  it("Auftauchen in einer Lücke füllt die Luft vollständig, unter dem Eis nicht", () => {
    const s = quiet();
    s.floes = [
      { x: -400, w: 380, bear: false },
      { x: 400, w: 400, bear: false },
    ]; // Lücke −20 … 400 über dem Wal
    s.air = 0.3;
    let breaths = 0;
    for (let i = 0; i < 120 && breaths === 0; i++)
      stepGame(s, 1 / 60, true, still, { breath: () => breaths++ });
    expect(breaths).toBe(1);
    expect(s.air).toBeGreaterThan(0.99);
  });
});

describe("Faire Spawns", () => {
  it("Produkte liegen immer ganz über dem Meeresgrund (auch die hohen Hosen)", () => {
    const s = createState(rng(5));
    const e = env(5);
    let lowest = 0;
    for (let i = 0; i < 60 * 300; i++) {
      stepGame(s, 1 / 60, s.y > 470 || s.air < 0.4, e);
      if (s.lives < 3) s.lives = 3;
      for (const o of s.objs) if (o.kind === "product") lowest = Math.max(lowest, o.y + o.h);
    }
    expect(lowest).toBeGreaterThan(600);
    expect(lowest).toBeLessThanOrEqual(FLOOR - 24 + 1e-9);
  });
  it("ein Hai, der den letzten freien Korridor schliessen würde, wird nicht gesetzt", () => {
    const s = quiet();
    const a = ASSETS.tauchgang.hai;
    // Hai bei 330 und Felsen ab ≈ 618: frei bleibt 400 … 618 (≈ 3 Walhöhen).
    s.objs.push({
      kind: "rock",
      x: 400,
      y: 600,
      w: 180,
      h: FLOOR - 600,
      asset: ASSETS.tauchgang.fels[0],
      vx: 0,
      phase: 0,
    });
    s.objs.push({ kind: "shark", x: 300, y: 330, w: a.w, h: a.h, asset: a, vx: -60, phase: 0 });
    expect(corridorFree(s, 460, 300, a.h)).toBe(true); // neben dem ersten Hai: Korridor bleibt
    expect(corridorFree(s, 460, 470, a.h)).toBe(false); // mitten hinein: übrig 400 … 466 und 540 … 618 – beide zu eng
    expect(SPAWN.corridor).toBeGreaterThan(2 * WH);
  });
  it("Haie erscheinen mit Vorlauf rechts ausserhalb (Ankündigung ≈ 0.7 s)", () => {
    const s = createState(rng(11));
    const e = env(11);
    let firstX = 0;
    for (let i = 0; i < 60 * 40 && !firstX; i++) {
      stepGame(s, 1 / 60, s.y > 470, e);
      const shark = s.objs.find((o) => o.kind === "shark");
      if (shark) firstX = shark.x;
    }
    expect(firstX).toBeGreaterThan(390 + 30 + 100);
  });
});

describe("Bildrate und lange Runden", () => {
  it("gleiche Wal-Bahn bei 30, 60 und 144 Bildern pro Sekunde (feste Teilschritte)", () => {
    const run = (fps: number) => {
      const s = quiet();
      // Eingabe wechselt bei jeder Bildrate exakt alle 0.5 s (ganze Frames), damit nur die Physik verglichen wird.
      for (let i = 0; i < 3 * fps; i++)
        stepGame(s, 1 / fps, Math.floor(i / (fps / 2)) % 2 === 0, env());
      return s.y;
    };
    const y60 = run(60);
    expect(Math.abs(run(30) - y60)).toBeLessThan(2);
    expect(Math.abs(run(144) - y60)).toBeLessThan(2);
  });

  it("30 Minuten Dauerlauf (Bot, Leben aufgefüllt): nichts wächst, keine ungültigen Werte, Tempo begrenzt", () => {
    const r = playBot("good", 4242, { maxT: 1800, immortal: true });
    expect(r.seconds).toBeGreaterThanOrEqual(1800);
    expect(r.maxObjs).toBeLessThan(30);
    expect(r.maxFloes).toBeLessThan(12);
    expect(Number.isFinite(r.score)).toBe(true);
    expect(r.score).toBeGreaterThan(1000);
    expect(r.breaths).toBeGreaterThan(100);
    // Fenster unter den Lücken bleibt über die ganze Runde fair
    expect(r.minWindow).toBeGreaterThan(0.9);
  }, 20_000); // 30 Spielminuten Simulation: unter Volllast im Gesamtlauf > 5 s Standard-Timeout

  it("drei volle Tag/Nacht-Zyklen in einem durchgehenden Lauf: Phasen in Reihenfolge, Punkte steigen nur, Luft gültig", () => {
    const s = createState(rng(99));
    const e = env(99);
    const phases: string[] = [];
    let lastScore = 0,
      minAir = 1,
      maxAir = 0,
      maxSpeed = 0;
    const end = 3 * DAY_NIGHT.cycleSeconds + 1;
    while (s.t < end) {
      stepGame(s, 1 / 60, s.y > 470 || s.air < 0.4, e);
      if (s.lives < 3) s.lives = 3; // nur der Zyklus wird geprüft, nicht das Können
      expect(s.score).toBeGreaterThanOrEqual(lastScore);
      lastScore = s.score;
      minAir = Math.min(minAir, s.air);
      maxAir = Math.max(maxAir, s.air);
      maxSpeed = Math.max(maxSpeed, s.speed);
      const p = skyState(s.t).phase;
      if (phases.at(-1) !== p) phases.push(p);
    }
    const one = ["day", "golden", "sunset", "twilight", "night", "dawn"];
    expect(phases).toEqual([...one, ...one, ...one, "day"]);
    expect(minAir).toBeGreaterThanOrEqual(0);
    expect(maxAir).toBeLessThanOrEqual(1);
    expect(maxSpeed).toBeLessThanOrEqual(DIFFICULTY.maxSpeed);
    // Tempo hängt nicht am Zyklus: am Ende jedes Zyklus gleich hoch (Maximum ab 120 s erreicht)
    expect(s.speed).toBe(DIFFICULTY.maxSpeed);
    expect(SURF).toBe(236);
  });
});
