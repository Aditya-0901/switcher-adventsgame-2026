import { describe, it, expect } from "vitest";
import { HEART_TARGETS, nextDeliveryStreak, nextPerfectStreak, seriesReward } from "@/game/heart-series";

describe("Herzserien", () => {
  it("Farbenlager belohnt genau jede zehnte richtige Aktion", () => {
    expect(HEART_TARGETS.farbenlager).toBe(10);
    expect(seriesReward(9, 10, 2).earned).toBe(false);
    expect(seriesReward(10, 10, 2).lives).toBe(3);
    expect(seriesReward(11, 10, 2).earned).toBe(false);
    expect(seriesReward(20, 10, 1).lives).toBe(2);
  });
  it("Geschenkturm belohnt vier perfekte Landungen in Folge", () => {
    expect(HEART_TARGETS.geschenkturm).toBe(4);
    expect(seriesReward(3, 4, 1).earned).toBe(false);
    expect(seriesReward(4, 4, 1).lives).toBe(2);
    expect(seriesReward(8, 4, 1).lives).toBe(2);
  });
  it("nicht-perfekt und Fehler resetten den Perfektzähler", () => {
    expect(nextPerfectStreak(3, false)).toBe(0);
    expect(nextPerfectStreak(3, true)).toBe(4);
    expect(seriesReward(nextPerfectStreak(3, false), 4, 2).earned).toBe(false);
  });
  it("Bescherung belohnt acht belieferte Häuser in Folge", () => {
    expect(HEART_TARGETS.bescherung).toBe(8);
    let streak = 0;
    for (let i = 0; i < 7; i++) streak = nextDeliveryStreak(streak, "delivered");
    expect(seriesReward(streak, HEART_TARGETS.bescherung, 2).earned).toBe(false);
    streak = nextDeliveryStreak(streak, "delivered");
    expect(seriesReward(streak, HEART_TARGETS.bescherung, 2)).toEqual({ earned: true, lives: 3, bonus: 0, progress: 0 });
    expect(seriesReward(16, HEART_TARGETS.bescherung, 1).lives).toBe(2);
  });
  it("Bescherung: leer durchgelaufenes Haus setzt die Serie auf 0, Fehlwurf nicht", () => {
    expect(nextDeliveryStreak(7, "houseMissed")).toBe(0);
    expect(nextDeliveryStreak(7, "throwMissed")).toBe(7);
    expect(nextDeliveryStreak(nextDeliveryStreak(7, "throwMissed"), "delivered")).toBe(8);
    expect(seriesReward(nextDeliveryStreak(7, "houseMissed"), HEART_TARGETS.bescherung, 2).earned).toBe(false);
  });
  it("maximal drei Herzen, stattdessen genau 20 Bonuspunkte", () => {
    for (const target of [10, 4, HEART_TARGETS.bescherung]) {
      expect(seriesReward(target, target, 3)).toEqual({ earned: true, lives: 3, bonus: 20, progress: 0 });
      expect(seriesReward(target - 1, target, 3).bonus).toBe(0);
      expect(seriesReward(target, target, 2).bonus).toBe(0);
    }
  });
});