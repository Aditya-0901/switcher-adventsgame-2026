import { describe, expect, it } from "vitest";
import {
  SPEED_SCALE,
  MAX_GIFTS_IN_AIR,
  aimShare,
  chimneyTolerance,
  goldAllowed,
  gullsAllowed,
  gullBody,
  gullFrame,
  gullBob,
  houseGap,
  houseSpeed,
  houseVariants,
  isBullseye,
  magnetRadius,
  missCostsHeart,
  windAllowed,
} from "@/game/bescherung.config";
import { TIERS } from "@/game/games";

describe("Bescherung-Phasen", () => {
  it("Starttempo 36 px/s, gleichmässig bis 52 bei 60 s – seit 16.11. jeweils × 1.06 (Auftraggeber: 5–8 % schneller)", () => {
    expect(SPEED_SCALE).toBe(1.06);
    [36, 44, 52].forEach((v, i) => expect(houseSpeed(i * 30)).toBeCloseTo(v * 1.06, 9));
  });
  it("Anfangsabstände 150–230 px", () => {
    expect(houseGap(0)).toEqual([150, 230]);
  });
  it("Alle Hausvarianten ab 15 s", () => {
    expect(houseVariants(10)).toEqual([0, 2]);
    expect(houseVariants(15)).toEqual([0, 1, 2]);
  });
  it("Gold ab 15 s", () => {
    expect(goldAllowed(14.99)).toBe(false);
    expect(goldAllowed(15)).toBe(true);
  });
  it("Wind weiterhin ab 60 s", () => {
    expect(windAllowed(59)).toBe(false);
    expect(windAllowed(60)).toBe(true);
  });
  it("Möwen ab 75 s", () => {
    expect(gullsAllowed(74.99)).toBe(false);
    expect(gullsAllowed(75)).toBe(true);
  });
  it("Nach 60 s alle 12 s +10 %", () => {
    expect(houseSpeed(71.9)).toBeCloseTo(52 * 1.06, 9);
    expect(houseSpeed(72)).toBeCloseTo(57.2 * 1.06);
    expect(houseSpeed(84) / houseSpeed(72)).toBeCloseTo(1.1);
  });
  it("Magnet linear 18 → 6 bei 60 s → 0 bei 90 s", () => {
    expect([0, 30, 60, 75, 90, 120].map(magnetRadius)).toEqual([18, 12, 6, 3, 0, 0]);
  });
  it("Zusätzliche Toleranz linear 8 → 0 bei 60 s", () => {
    expect([0, 30, 60, 90].map(chimneyTolerance)).toEqual([8, 4, 0, 0]);
  });
  it("Volltreffer nur innere 60 % ohne Magnet", () => {
    expect(isBullseye(0.5, false)).toBe(true);
    expect(isBullseye(0.5, true)).toBe(false);
    expect(isBullseye(0.1, false)).toBe(false);
  });
  it("Gestrichelte Flugbahn bleibt das ganze Spiel voll sichtbar", () => {
    expect([0, 15, 60, 120, 300].map((t) => aimShare(t, 10, 5))).toEqual([1, 1, 1, 1, 1]);
  });
  it("Vergessenes Haus kostet ab 20 s ein Herz", () => {
    expect(missCostsHeart(19.99)).toBe(false);
    expect(missCostsHeart(20)).toBe(true);
  });
  it("Maximal drei Geschenke gleichzeitig", () => {
    expect(MAX_GIFTS_IN_AIR).toBe(3);
  });
  it("Möwenfolge 1-2-3-4-3-2 bei 10 Bildern/s", () => {
    expect([0.01, 0.11, 0.21, 0.31, 0.41, 0.51, 0.61].map(gullFrame)).toEqual([
      0, 1, 2, 3, 2, 1, 0,
    ]);
  });
  it("Körper-Hitbox 60 × 24 bleibt bei Spiegelung und ±3 px Bewegung passend", () => {
    expect(gullBody(100, 200, 80, 0)).toEqual({ x: 142, y: 228, halfW: 30, halfH: 12 });
    expect(gullBody(100, 200, -80, 0).x).toBe(138);
    expect(gullBob(0.15)).toBeCloseTo(3);
    expect(gullBob(0.45)).toBeCloseTo(-3);
  });
  it("Schwellen 300 / 500 / 650 / 850 (Kundenentscheid)", () => {
    expect(TIERS.bescherung.map((t) => t.at)).toEqual([300, 500, 650, 850]);
  });
});

import { DROP_SECONDS, JET_SECONDS, SQUASH_SECONDS, chocoFountain } from "@/game/bescherung.config";
describe("Schokoladenfontäne", () => {
  it("Strahl 0.35 s, Tropfen 0.7 s, Squash 0.15 s", () => {
    expect([JET_SECONDS, DROP_SECONDS, SQUASH_SECONDS]).toEqual([0.35, 0.7, 0.15]);
  });
  it("10 bis 16 Tropfen je Wurf", () => {
    expect(chocoFountain(1, -1, () => 0).drops).toHaveLength(10);
    expect(chocoFountain(1, -1, () => 0.999).drops).toHaveLength(16);
  });
  it("Strahl zeigt in Wurfrichtung", () => {
    const f = chocoFountain(300, -400, () => 0.5);
    expect(f.dx).toBeCloseTo(0.6);
    expect(f.dy).toBeCloseTo(-0.8);
  });
});
