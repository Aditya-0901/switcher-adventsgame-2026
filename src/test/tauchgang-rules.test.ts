/**
 * Tauchgang – Schwierigkeitskurve und Fairness-Regeln (tauchgang.config.ts):
 * stetig, begrenzt, Luftlücken mit fairem Zeitfenster, Lücken oft genug, Felsen und Haie begrenzt.
 */
import { describe, expect, it } from "vitest";
import {
  DIFFICULTY,
  GAPS,
  SPAWN,
  WW,
  airSeconds,
  difficulty,
  floeWidth,
  gapWidth,
  rockScale,
  scrollSpeed,
  sharkInterval,
  sharkSpeed,
  speedLevel,
} from "@/game/tauchgang.config";
import { ASSETS } from "@/game/assets";
import { LEGACY_RULES } from "@/sim/tauchgang-bot";

const times = Array.from({ length: 3601 }, (_, i) => i * 0.5); // 0 … 30 min
const rs = [0, 0.25, 0.5, 0.75, 0.999];

describe("Tempo: weich steigend, begrenzt, ohne Sprünge", () => {
  it("beginnt einsteigerfreundlich bei 120 px/s und endet bei 230 px/s", () => {
    expect(scrollSpeed(0)).toBe(120);
    expect(scrollSpeed(DIFFICULTY.rampSeconds)).toBe(DIFFICULTY.maxSpeed);
    expect(Math.max(...times.map(scrollSpeed))).toBe(230);
  });
  it("steigt monoton und nie um mehr als 1 px/s pro 0.5 s (kein Stufensprung wie früher +15.6)", () => {
    for (let i = 1; i < times.length; i++) {
      const d = scrollSpeed(times[i]!) - scrollSpeed(times[i - 1]!);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(1.5);
    }
    // früher: Sprung an jeder 15-s-Grenze
    expect(LEGACY_RULES.scrollSpeed(15) - LEGACY_RULES.scrollSpeed(14.9)).toBeGreaterThan(15);
  });
  it("Luft reicht anfangs 14 s, nie unter 9.5 s; «Schneller!» endet mit dem Höchsttempo", () => {
    expect(airSeconds(0)).toBe(14);
    expect(Math.min(...times.map(airSeconds))).toBe(9.5);
    expect(speedLevel(10_000)).toBe(speedLevel(DIFFICULTY.rampSeconds));
    expect(difficulty(10_000)).toBe(1);
  });
});

describe("Luftlücken: grösser, faires Zeitfenster, oft genug", () => {
  it("Zeit unter jeder Lücke ≥ 0.95 s – zu jedem Zeitpunkt (früher spät unter 0 s: unmöglich)", () => {
    for (const t of times)
      for (const r of rs)
        expect((gapWidth(t, r) - WW) / scrollSpeed(t)).toBeGreaterThanOrEqual(0.95);
    // Beleg für den alten Fehler: Lücke ≤ 150 px bei 280 px/s, Wal 120 px breit
    expect((LEGACY_RULES.gapWidth(200, 0.999) - WW) / LEGACY_RULES.scrollSpeed(200)).toBeLessThan(
      0.15,
    );
  });
  it("Abnahme: Lücken 10–15 % schmaler als die Vorversion (früh, mitte, spät), aber ≥ 1.3× die ursprünglichen", () => {
    const mean = (f: (r: number) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    // Vorversion (vor der Abnahme): 150 px Platz + Tempo × (1.6 → 1.1 s) × Streuung
    const previous = (t: number, r: number) =>
      150 +
      scrollSpeed(t) *
        (1.6 + (1.1 - 1.6) * difficulty(t)) *
        (GAPS.spreadMin + (GAPS.spreadMax - GAPS.spreadMin) * r);
    for (const t of [0, 30, 60, 90, 120, 600]) {
      const ratio = mean((r) => gapWidth(t, r)) / mean((r) => previous(t, r));
      expect(ratio).toBeGreaterThanOrEqual(0.85);
      expect(ratio).toBeLessThanOrEqual(0.9);
    }
    expect(
      mean((r) => gapWidth(0, r)) / mean((r) => LEGACY_RULES.gapWidth(0, r)),
    ).toBeGreaterThanOrEqual(1.3);
    expect(
      mean((r) => gapWidth(600, r)) / mean((r) => LEGACY_RULES.gapWidth(600, r)),
    ).toBeGreaterThanOrEqual(2.4);
  });
  it("von Lücke zu Lücke höchstens 42 % der vollen Luft, Schollen nie schmaler als die Original-Grafik", () => {
    // Alle Kombinationen prüfen, Verstösse sammeln und einmal vergleichen (gleiche Prüfung, ohne 90 000 expect-Aufrufe).
    const bad: string[] = [];
    for (const t of times)
      for (const rg of rs)
        for (const rf of rs) {
          const gap = gapWidth(t, rg);
          const w = floeWidth(t, rf, gap);
          if (w < GAPS.floeMin) bad.push(`t=${t} Scholle ${w} < ${GAPS.floeMin}`);
          if (w % 8 !== 0) bad.push(`t=${t} Breite ${w} nicht gerundet`); // begrenzte Anzahl Breiten (Caches)
          const period = (gap + w) / scrollSpeed(t);
          const limit = GAPS.maxPeriodShare * airSeconds(t) + 8 / scrollSpeed(t) + 1e-9;
          if (period > limit)
            bad.push(`t=${t} Abstand ${period.toFixed(2)} s > ${limit.toFixed(2)} s`);
        }
    expect(bad).toEqual([]);
  });
});

describe("Hindernisse: begrenzt, auch in sehr langen Runden", () => {
  it("kein Felsen höher als 300 px; endlich viele Grössen", () => {
    const sizes = new Set<number>();
    for (const t of times)
      for (const r of rs)
        for (const a of ASSETS.tauchgang.fels) {
          const k = rockScale(t, r, a.h);
          expect(a.h * k).toBeLessThanOrEqual(SPAWN.rockMaxH);
          sizes.add(k);
        }
    expect(sizes.size).toBeLessThan(60);
    // früher unbegrenzt: nach 5 min bis 2.7-fach (Fels 3 über 600 px hoch)
    expect(240 * LEGACY_RULES.rockScale(300, 0.999, 240)).toBeGreaterThan(600);
  });
  it("Haie: Eigentempo ≤ 130 px/s, Abstand ≥ 1.6 s (früher nach 5 min 490 px/s und < 0.8 s)", () => {
    for (const t of times)
      for (const r of rs) {
        expect(sharkSpeed(t, r)).toBeLessThanOrEqual(130);
        expect(sharkInterval(t, r)).toBeGreaterThanOrEqual(1.6);
      }
    expect(LEGACY_RULES.sharkSpeed(300, 0.999)).toBeGreaterThan(480);
    expect(LEGACY_RULES.sharkInterval(300, 0)).toBeLessThan(0.8);
  });
});
