import { deliveryBonus, packagesFor, omegaFor, swingRangeFor, trolleyOffset, waveFactor, gustsActive } from "@/game/geschenkturm.config";
import { describe, expect, it } from "vitest";
import { alphaMask, erode, masksOverlap } from "@/game/collision";
import { landing, stability, PACKAGE_WIDTH, PACKAGE_HEIGHT, tailSupport, finTopUnder } from "@/game/stacking";

describe("Tauchgang Alpha-Kollision", () => {
  it("nur Alpha >128 ist fest", () => expect([...alphaMask([0, 128, 129, 255], 4, 1).bits]).toEqual([0, 0, 1, 1]));
  it("4 px Erosion entfernt den äusseren Maskenring", () => {
    const m = erode(alphaMask(Array(25).fill(255), 5, 5), 1);
    expect(m.bits.reduce((a, b) => a + b, 0)).toBe(9);
    expect(m.bits[0]).toBe(0); expect(m.bits[12]).toBe(1);
  });
  it("transparente Bereiche kollidieren trotz überlappender Rechtecke nicht", () => {
    const a = alphaMask([255, 0, 0, 0], 2, 2), b = alphaMask([0, 0, 0, 255], 2, 2);
    const p = { x: 0, y: 0, w: 8, h: 8 };
    expect(masksOverlap(a, p, b, p)).toBe(false);
    expect(masksOverlap(a, p, a, p)).toBe(true);
    expect(masksOverlap(a, { ...p, angle: Math.PI }, b, p)).toBe(true);
  });
});

describe("Feste Pakete auf der Schwanzflosse", () => {
  const base = { l: -32, r: 32, y: 650 };
  it("Pakete bleiben 90 px breit im Verhältnis 112×96", () => {
    expect(PACKAGE_WIDTH).toBe(90); expect(PACKAGE_HEIGHT / PACKAGE_WIDTH).toBe(96 / 112);
  });
  it("versetzt aber mit Mitte auf der Auflage bleibt liegen und gibt 5", () => {
    expect(landing(30, base)).toEqual({ supported: true, perfect: false, points: 5 });
  });
  it("Mitte ausserhalb fällt ohne Punkte", () => {
    expect(landing(33, base)).toEqual({ supported: false, perfect: false, points: 0 });
  });
  it("perfekt ist strikt < 6 px (PERFECT_WINDOW, freigegeben 15.11.) und gibt 20", () => {
    expect(landing(5.99, base).points).toBe(20); expect(landing(6, base).points).toBe(5);
  });
  it("mehrere gestützte Verschiebungen in gleicher Richtung kippen", () => {
    const blocks = [0, 25, 50].map(cx => ({ cx, w: 90 }));
    expect(stability(blocks.slice(0, 2), base, 0).level).toBe(-1);
    expect(stability(blocks, base, 0).level).toBe(1);
  });
  it("Schaukel-Neigung kann Schwerpunkt über die Kante bewegen", () => {
    const blocks = [25, 25].map(cx => ({ cx, w: 90 }));
    expect(stability(blocks, base, 0).level).toBe(-1);
    expect(stability(blocks, base, 0.2).level).toBe(0);
  });
  it("8 genaue Pakete bleiben stabil und ergeben 160 + 30 Lieferungsbonus", () => {
    const blocks = Array.from({ length: 8 }, () => ({ cx: 0, w: 90 }));
    expect(stability(blocks, base, 0.04).level).toBe(-1);
    expect(blocks.reduce(sum => sum + landing(0, base).points, deliveryBonus(1))).toBe(190);
  });
  it("Lieferungsbonus 30 × Lieferung, Pakete 8/10/12", () => {
    expect([1, 2, 3].map(deliveryBonus)).toEqual([30, 60, 90]);
    expect([1, 2, 3, 4, 5, 6].map(packagesFor)).toEqual([8, 8, 10, 10, 12, 12]);
  });
  it("Pendel +9 %, Auslenkung +5 px bis ±110, Wellen +20 % je Lieferung", () => {
    expect(omegaFor(2) / omegaFor(1)).toBeCloseTo(1.09);
    expect(swingRangeFor(2, 50)).toBe(55); expect(swingRangeFor(30, 50)).toBe(110);
    expect(waveFactor(2)).toBeCloseTo(1.2);
  });
  it("Laufkatze ab Lieferung 3 (±25), ab 5 ±40; Böen ab 4", () => {
    expect(trolleyOffset(1, 1.25)).toBe(0);
    expect(trolleyOffset(2, 1.25)).toBe(0); expect(trolleyOffset(3, 1.25)).toBeCloseTo(25); expect(trolleyOffset(5, 1.25)).toBeCloseTo(40);
    expect(gustsActive(3)).toBe(false); expect(gustsActive(4)).toBe(true);
  });
  it("Auflage = ganze Flosse inkl. rechtem Lappen bis vor die Mütze", () => {
    const alpha = new Uint8Array(300 * 183);
    const topAt = (x: number) => x <= 55 ? 31 + x / 8 : x <= 75 ? 50 : x <= 150 ? 46 - (x - 80) / 7 : 13;
    for (let x = 0; x < 200; x++) for (let y = Math.round(topAt(x)); y < 90; y++) alpha[y * 300 + x] = 255;
    const s = tailSupport(alpha, 300, 183)!;
    expect(s.l).toBe(0);
    expect(s.r).toBeGreaterThanOrEqual(145);
    expect(s.r).toBeLessThan(151);
    expect(s.y).toBe(31);
  });
  it("Auflagehöhe = höchster Punkt unter der Grundfläche (über der Kerbe)", () => {
    const tops = [40, 38, 50, 50, 50, 36, 44];
    expect(finTopUnder(tops, 2, 4)).toBe(50);
    expect(finTopUnder(tops, 1, 5)).toBe(36);
  });
});
import { MAX_ENV_TILT, clampTilt, stability as stab2, PACKAGE_SUPPORT as PS } from "@/game/stacking";
describe("Gerader Turm kippt nie durch Wellen", () => {
  it("12 Pakete (±4 px) bleiben bei maximaler Umwelt-Neigung stehen", () => {
    const base = { l: -59, r: 59, y: 0 };
    const tower = Array.from({ length: 12 }, (_, i) => ({ cx: i % 2 ? 4 : -4, w: 90 }));
    for (const a of [-1, 1]) {
      const raw = stab2(tower, base, 0).risk;
      expect(stab2(tower, base, clampTilt(a * 0.5, raw)).level).toBe(-1);
    }
  });
  it("Schwerpunkt eines geraden 12er-Turms wandert max. 50 % der halben Auflage", () => {
    const tower = Array.from({ length: 12 }, () => ({ cx: 0, w: 90 }));
    expect(stab2(tower, { l: -59, r: 59, y: 0 }, MAX_ENV_TILT).risk).toBeLessThanOrEqual(0.5 + 1e-9);
    expect(PS).toBe(72);
  });
});
