/**
 * Bescherung – Spielkern: Bildraten-Unabhängigkeit, Zielhilfe = Flugbahn, getrennter Zufall, feste Geometrie,
 * unveränderte Punkte-/Herzregeln, Rundenende, Dauerlauf mit dem Bot (echter Kern).
 */
import { describe, expect, it } from "vitest";
import {
  CHIMNEY_W,
  GRAV,
  LAUNCH,
  MEASURED_GEOMETRY,
  advance,
  aimPath,
  chimney,
  createGame,
  descendTime,
  drainEvents,
  flightAt,
  launchVel,
  seededRng,
  start,
  tryThrow,
  type BState,
  type Drag,
} from "@/game/bescherung.core";
import { aimAt, playBot } from "@/sim/bescherung-bot";
import { TIERS } from "@/game/games";

const up = (dx: number, dy = -120): Drag => ({ sx: 0, sy: 0, x: dx, y: dy });
const started = (seed = 1) => {
  const s = createGame(seed);
  start(s);
  return s;
};
/** Bis genau zur Zeit t laufen (Frames der Länge dt, letzter Rest exakt). */
const runTo = (s: BState, t: number, dt: number) => {
  while (s.t + dt < t - 1e-12 && !s.over) advance(s, dt);
  if (!s.over) advance(s, t - s.t);
};
/** Würfe alle 1.5 s bis 70 s: deckt Tempoknick (60 s), Wind und Gold ab. */
const THROWS_AT = Array.from({ length: 46 }, (_, i) => 1 + i * 1.5);
const END = 72;
/** Gleicher Ablauf mit Würfen zu festen Spielzeiten, beliebige Bildrate. */
function scripted(dt: number | (() => number), seed = 42) {
  const s = started(seed);
  const frame = typeof dt === "number" ? () => dt : dt;
  const out: string[] = [];
  for (const t of THROWS_AT) {
    while (s.t + 0.05 < t && !s.over) advance(s, frame());
    if (s.over) break;
    advance(s, t - s.t);
    const target = s.houses.find((h) => !h.delivered && !h.missed && chimney(s.geo, h).x > 100);
    const d = target ? aimAt(s, target, 0) : null;
    if (d) tryThrow(s, d);
  }
  while (s.t < END - 1e-9 && !s.over) advance(s, Math.min(frame(), END - s.t));
  for (const e of drainEvents(s))
    if (e.kind === "delivered") out.push(`${e.points}${e.full ? "F" : ""}`);
  return { s, out };
}

describe("Bildrate: gleiche Würfe, gleiches Ergebnis", () => {
  it("30 / 60 / 120 / 144 Hz und unregelmässige Frames liefern identische Treffer, Punkte und Häuser", () => {
    const r = seededRng(9);
    const runs = [1 / 30, 1 / 60, 1 / 120, 1 / 144, () => 0.004 + r() * 0.04].map((dt) =>
      scripted(dt),
    );
    const ref = runs[0]!;
    expect(ref.out.length).toBeGreaterThanOrEqual(8);
    expect(ref.s.wind).not.toBe(0);
    for (const run of runs) {
      expect(run.out).toEqual(ref.out);
      expect(run.s.score).toBe(ref.s.score);
      expect(run.s.delivered).toBe(ref.s.delivered);
      expect(run.s.houses.map((h) => h.v)).toEqual(ref.s.houses.map((h) => h.v));
      run.s.houses.forEach((h, i) => expect(h.x).toBeCloseTo(ref.s.houses[i]!.x, 6));
    }
  });

  it("Flug eines Geschenks: Position nach 0.8 s bei 30 und 144 Hz gleich (exakte Bewegung, auch mit Wind)", () => {
    const pos = (dt: number) => {
      const s = started(3);
      s.t = 70;
      s.wind = 37;
      s.nextWind = s.nextGull = 1e9;
      s.houses = [{ x: 5000, v: 0, gold: false, delivered: false, missed: false }];
      tryThrow(s, up(30));
      runTo(s, 70.8, dt);
      return s.gifts[0]!;
    };
    const a = pos(1 / 30),
      b = pos(1 / 144);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
  });
});

describe("Zielhilfe zeigt die echte Flugbahn", () => {
  it("jeder Punkt der gestrichelten Linie liegt auf dem tatsächlichen Flug (Wind inklusive, ohne Magnet)", () => {
    const s = started(5);
    s.t = 95; // Magnet 0
    s.wind = -28;
    s.nextWind = s.nextGull = 1e9;
    s.houses = [{ x: 5000, v: 0, gold: false, delivered: false, missed: false }];
    const d = up(-25, -140);
    const v = launchVel(d);
    const path = aimPath(v.vx, v.vy, s.wind);
    tryThrow(s, d);
    const g = s.gifts[0]!;
    for (let i = 1; i < path.length && !g.dead; i++) {
      advance(s, 1 / 45);
      expect(g.x).toBeCloseTo(path[i]!.x, 6);
      expect(g.y).toBeCloseTo(path[i]!.y, 6);
    }
  });

  it("früher: dieselbe Flugbahn lag je nach Bildrate bis zu ~10 px auseinander (Beleg für die Korrektur)", () => {
    const v = launchVel(up(40));
    const euler = (dt: number) => {
      const vx = v.vx;
      let x = LAUNCH.x,
        y = LAUNCH.y,
        vy = v.vy,
        py = y;
      for (;;) {
        py = y;
        vy += GRAV * dt;
        x += vx * dt;
        y += vy * dt;
        if (vy > 0 && py < 415 && y >= 415) return x;
      }
    };
    expect(euler(1 / 144) - euler(1 / 30)).toBeGreaterThan(8);
    const exact = flightAt(v.vx, v.vy, 0, descendTime(v.vy, 415)!).x;
    expect(exact).toBeGreaterThan(euler(1 / 144));
  });
});

describe("Geometrie und Zufall", () => {
  it("Kamine stehen fest (gemessene Bildränder), unabhängig vom Nachladen der Bilder", () => {
    expect(MEASURED_GEOMETRY).toEqual({ housePad: [12, 12, 12], uferTop: 10 });
    expect([0, 1, 2].map((v) => chimney(MEASURED_GEOMETRY, { x: 0, v }))).toEqual([
      { x: 76, y: 415 },
      { x: 85, y: 382 },
      { x: 71, y: 430 },
    ]);
  });

  it("gleicher Startwert = gleiche Runde; Deko-Zufall verschiebt den Spielablauf nicht", () => {
    const a = scripted(1 / 60, 77);
    const s2 = createGame(77);
    s2.deco = seededRng(123456); // andere Rauchwölkchen
    start(s2);
    const b = { s: s2 };
    // gleiche Würfe wie scripted()
    for (const t of THROWS_AT) {
      while (b.s.t + 0.05 < t && !b.s.over) advance(b.s, 1 / 60);
      if (b.s.over) break;
      advance(b.s, t - b.s.t);
      const target = b.s.houses.find(
        (h) => !h.delivered && !h.missed && chimney(b.s.geo, h).x > 100,
      );
      const d = target ? aimAt(b.s, target, 0) : null;
      if (d) tryThrow(b.s, d);
    }
    while (b.s.t < END - 1e-9 && !b.s.over) advance(b.s, Math.min(1 / 60, END - b.s.t));
    expect(b.s.score).toBe(a.s.score);
    expect(b.s.houses.map((h) => [h.v, h.gold])).toEqual(a.s.houses.map((h) => [h.v, h.gold]));
    expect(createGame(5).houses).toEqual(createGame(5).houses);
  });
});

describe("Regeln unverändert", () => {
  /** Wartet auf das nächste erreichbare Haus (Gold nach Wunsch) und wirft mit Zielfehler offset. */
  const throwAt = (s: BState, offset: number, gold = false) => {
    let h = s.houses.find((x) => !x.delivered && !x.missed && chimney(s.geo, x).x > 120);
    for (let i = 0; i < 2000 && !(h && aimAt(s, h, offset)); i++) {
      advance(s, 1 / 60);
      h = s.houses.find((x) => !x.delivered && !x.missed && chimney(s.geo, x).x > 120);
    }
    h!.gold = gold;
    drainEvents(s);
    expect(tryThrow(s, aimAt(s, h!, offset)!)).not.toBeNull();
    for (let i = 0; i < 200 && s.gifts.length; i++) advance(s, 1 / 60);
    return drainEvents(s).find((e) => e.kind === "delivered");
  };

  it("Volltreffer 20, Randtreffer 10, ab Serie 3 doppelt, Gold dreifach", () => {
    const s = started(11);
    s.t = 100; // ohne Magnet und Zusatztoleranz
    s.nextWind = s.nextGull = 1e9;
    advance(s, 0.5);
    const full = throwAt(s, 0);
    expect(full).toMatchObject({ full: true, points: 20 });
    const edge = throwAt(s, 11);
    expect(edge).toMatchObject({ full: false, points: 10 });
    s.streak = 2;
    expect(throwAt(s, 0, true)).toMatchObject({ points: 20 * 2 * 3, gold: true });
  });

  it("knapp neben dem Kamin = kein Treffer (genau 1 px ausserhalb der Kante, ohne Toleranz)", () => {
    const s = started(12);
    s.t = 100;
    s.nextWind = s.nextGull = 1e9;
    advance(s, 0.5);
    expect(throwAt(s, CHIMNEY_W / 2 + 1)).toBeUndefined();
  });

  it("8 Häuser in Folge = Herz zurück, bei vollen Herzen +20", () => {
    const s = started(13);
    s.t = 100;
    s.nextWind = s.nextGull = 1e9;
    advance(s, 0.5);
    s.lives = 2;
    s.streak = 7;
    throwAt(s, 0);
    expect(s.lives).toBe(3);
    s.streak = 15;
    const before = s.score;
    throwAt(s, 0);
    expect(s.score - before).toBe(40 + 20);
  });

  it("vergessenes Haus: vor 20 s kein Herz, danach −1; bei 0 Herzen Rundenende genau einmal, danach Stillstand", () => {
    const s = started(14);
    runTo(s, 19, 1 / 60);
    expect(s.lives).toBe(3);
    runTo(s, 60, 1 / 60);
    expect(s.lives).toBeLessThan(3);
    for (let i = 0; i < 20000 && !s.over; i++) advance(s, 1 / 60);
    expect(s.over).toBe(true);
    const overs = drainEvents(s).filter((e) => e.kind === "over");
    expect(overs).toHaveLength(1);
    const t = s.t;
    advance(s, 1);
    expect(s.t).toBe(t);
    expect(tryThrow(s, up(0))).toBeNull();
  });

  it("höchstens drei Geschenke gleichzeitig; zu kurzer oder nach unten gerichteter Wisch wirft nicht", () => {
    const s = started(15);
    expect(tryThrow(s, up(0, -10))).toBeNull();
    expect(tryThrow(s, up(0, 120))).toBeNull();
    expect(tryThrow(s, up(0))).not.toBeNull();
    expect(tryThrow(s, up(5))).not.toBeNull();
    expect(tryThrow(s, up(-5))).not.toBeNull();
    expect(tryThrow(s, up(10))).toBeNull();
    expect(createGame(1).started).toBe(false);
    expect(tryThrow(createGame(1), up(0))).toBeNull();
  });

  it("Möwe: ein Geschenk trifft höchstens eine Möwe (eine Meldung)", () => {
    const s = started(16);
    s.t = 80;
    s.nextWind = s.nextGull = 1e9;
    s.houses = [{ x: 5000, v: 0, gold: false, delivered: false, missed: false }];
    const p = flightAt(launchVel(up(0)).vx, launchVel(up(0)).vy, 0, 0.25);
    s.gulls = [
      { x: p.x - 42, y: p.y - 28, vx: 0.0001 },
      { x: p.x - 42, y: p.y - 28, vx: 0.0001 },
    ];
    tryThrow(s, up(0));
    for (let i = 0; i < 30; i++) advance(s, 1 / 60);
    expect(drainEvents(s).filter((e) => e.kind === "toast" && e.text === "Möwe!")).toHaveLength(1);
  });
});

describe("Dauerlauf und Fairness (Bot im echten Kern)", () => {
  it("perfekter Werfer: kein Herzverlust in den ersten 120 s, Spielende nur durch das steigende Tempo", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const r = playBot({ seed, sigma: 0, rt: 0.9, maxT: 120 });
      expect(r.s.lives).toBe(3);
      expect(r.missedHouses).toBe(0);
    }
  }, 60_000);

  it("lange Sitzungen: Zustand bleibt begrenzt, Runden enden sauber", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const r = playBot({ seed: 500 + seed, level: "pro", maxT: 900 });
      expect(r.maxGifts).toBeLessThanOrEqual(3 + 3);
      expect(r.maxHouses).toBeLessThanOrEqual(5);
      expect(r.s.puffs.length).toBeLessThan(100);
      expect(Number.isFinite(r.s.score)).toBe(true);
      expect(r.s.over || r.seconds >= 900).toBe(true);
    }
  }, 60_000);

  it("Gutscheinstufen 300 / 500 / 650 / 850 bleiben (Kundenentscheid); alle Stufen erreichbar, 30 % bleibt selten", () => {
    expect(TIERS.bescherung.map((t) => t.at)).toEqual([300, 500, 650, 850]);
    const reach = (lv: "avg" | "good" | "pro") => {
      const sc = Array.from(
        { length: 40 },
        (_, i) => playBot({ seed: 900 + i, level: lv, maxT: 900 }).s.score,
      );
      return TIERS.bescherung.map((t) => sc.filter((x) => x >= t.at).length / sc.length);
    };
    const avg = reach("avg"),
      pro = reach("pro");
    expect(avg[0]).toBeGreaterThan(0.5); // 5 % für die meisten erreichbar
    expect(avg[3]).toBeLessThan(0.1); // 30 % für Durchschnittsspieler selten
    expect(pro[3]).toBeGreaterThan(0.3); // für sehr gute Spieler erreichbar
  }, 60_000);
});
