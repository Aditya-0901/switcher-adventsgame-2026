/**
 * Tauchgang – Tag/Nacht-Zyklus: Reihenfolge der Phasen, stetige Übergänge über drei volle Zyklen
 * (auch an der Zyklusgrenze), Sonne/Mond ohne Sprünge, Nacht hell genug, nur von der Spielzeit abhängig.
 */
import { describe, expect, it } from "vitest";
import { DAY_NIGHT } from "@/game/tauchgang.config";
import {
  HORIZON_Y,
  KEYS,
  cyclePhase,
  lightSourceX,
  lookAt,
  moonAt,
  phaseAt,
  skyState,
  sunAt,
  type Look,
} from "@/game/tauchgang.daynight";

const C = DAY_NIGHT.cycleSeconds;
const DT = 0.05;
const N = Math.round((3 * C) / DT); // drei volle Zyklen in 50-ms-Schritten

const channels = (l: Look) => [
  ...l.skyTop,
  ...l.skyHorizon,
  ...l.sea.flat(),
  ...l.light,
  ...l.haze,
  ...l.ambient,
  l.seaAlpha * 255,
  l.lightK * 255,
  l.ambientA * 255,
  l.stars * 255,
  l.bio * 255,
  l.vignette * 255,
];

describe("Tag/Nacht: Phasen und Takt", () => {
  it("ein Zyklus durchläuft Tag → Goldene Stunde → Sonnenuntergang → Dämmerung → Nacht → Morgen → Tag", () => {
    const seq: string[] = [];
    for (let i = 0; i <= 1000; i++) {
      const p = phaseAt(i / 1000);
      if (seq.at(-1) !== p) seq.push(p);
    }
    expect(seq).toEqual(["day", "golden", "sunset", "twilight", "night", "dawn", "day"]);
  });
  it("dreimal hintereinander dieselbe Folge (Spielzeit 0 … 360 s)", () => {
    const seq: string[] = [];
    for (let i = 0; i <= N; i++) {
      const p = skyState(i * DT).phase;
      if (seq.at(-1) !== p) seq.push(p);
    }
    const one = ["day", "golden", "sunset", "twilight", "night", "dawn"];
    expect(seq).toEqual([...one, ...one, ...one, "day"]);
  });
  it("hängt nur von der Spielzeit ab (Pause friert ein, Weiterspielen springt nicht)", () => {
    expect(cyclePhase(0)).toBe(0);
    expect(cyclePhase(C)).toBeCloseTo(0, 10);
    expect(cyclePhase(37.3)).toBe(cyclePhase(37.3));
    expect(skyState(37.3)).toEqual(skyState(37.3));
  });
  it("Schlüsselbilder aufsteigend, Ring geschlossen (letztes → erstes)", () => {
    for (let i = 1; i < KEYS.length; i++) expect(KEYS[i]!.at).toBeGreaterThan(KEYS[i - 1]!.at);
    expect(KEYS[0]!.at).toBe(0);
  });
});

describe("Tag/Nacht: stetig über drei Zyklen und die Zyklusgrenzen", () => {
  it("keine Farb- oder Lichtsprünge: jeder Kanal ändert sich pro 50 ms um < 2.5 (von 255)", () => {
    let prev = channels(skyState(0).look),
      worst = 0;
    for (let i = 1; i <= N; i++) {
      const cur = channels(skyState(i * DT).look);
      for (let c = 0; c < cur.length; c++) worst = Math.max(worst, Math.abs(cur[c]! - prev[c]!));
      prev = cur;
    }
    expect(worst).toBeLessThan(2.5);
  });
  it("Sonne und Mond: wo sichtbar (> 1 %) keine Sprünge (< 3 px pro 50 ms), Sichtbarkeit stetig", () => {
    for (const body of [sunAt, moonAt]) {
      let p = body(cyclePhase(0));
      for (let i = 1; i <= N; i++) {
        const b = body(cyclePhase(i * DT));
        expect(Math.abs(b.alpha - p.alpha)).toBeLessThan(0.05);
        if (b.alpha > 0.01 && p.alpha > 0.01) {
          expect(Math.abs(b.x - p.x)).toBeLessThan(3);
          expect(Math.abs(b.y - p.y)).toBeLessThan(3);
        }
        p = b;
      }
    }
  });
  it("Lichtrichtung der Strahlen folgt stetig, auch bei Sonnenauf- und -untergang (< 1.5 px pro 50 ms)", () => {
    let p = lightSourceX(0);
    for (let i = 1; i <= N; i++) {
      const x = lightSourceX(cyclePhase(i * DT));
      expect(Math.abs(x - p)).toBeLessThan(1.5);
      p = x;
    }
  });
  it("Sonne steht beim Start sichtbar am Himmel, Mond in der Nacht; beide gehen hinter dem Horizont unter", () => {
    expect(sunAt(0).alpha).toBe(1);
    expect(sunAt(0).y).toBeLessThan(HORIZON_Y - 20);
    expect(moonAt(0.72).alpha).toBe(1);
    expect(sunAt(0.72).alpha).toBe(0);
    expect(moonAt(0.2).alpha).toBe(0);
  });
});

describe("Tag/Nacht: Nacht bleibt lesbar", () => {
  it("Nachtlicht ≥ 0.3, Wasser in der Mitte nicht schwarz, Sterne und Plankton nur nachts", () => {
    const night = lookAt(0.72),
      day = lookAt(0.15);
    expect(night.lightK).toBeGreaterThanOrEqual(0.3);
    const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    expect(lum(night.sea[2])).toBeGreaterThan(40);
    expect(night.stars).toBeGreaterThanOrEqual(0.9);
    expect(day.stars).toBe(0);
    expect(day.bio).toBe(0);
  });
});
