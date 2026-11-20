import { describe, expect, it } from "vitest";
import { rankPoints, reachedTiers, TIERS, voucherCode } from "@/game/games";

describe("Gutschein-Stufen", () => {
  it("Schwellen je Spiel", () => {
    expect(TIERS.tauchgang.map((t) => t.at)).toEqual([130, 200, 280, 420]);
    expect(TIERS.farbenlager.map((t) => t.at)).toEqual([550, 900, 1500, 2600]);
    expect(TIERS.geschenkturm.map((t) => t.at)).toEqual([440, 750, 1900, 2550]);
    expect(TIERS.bescherung.map((t) => t.at)).toEqual([300, 500, 650, 850]);
  });
  it("unter der 5-%-Schwelle kein Gutschein, darüber gestaffelt", () => {
    expect(reachedTiers("tauchgang", 129)).toEqual([]);
    expect(reachedTiers("tauchgang", 200)).toEqual([5, 10]);
    expect(reachedTiers("bescherung", 2000)).toContain(30);
  });
  it("Bescherung: 5 % ab 300 Punkten, 10 % weiterhin ab 500", () => {
    expect(reachedTiers("bescherung", 299)).toEqual([]);
    expect(reachedTiers("bescherung", 300)).toEqual([5]);
    expect(reachedTiers("bescherung", 499)).toEqual([5]);
    expect(reachedTiers("bescherung", 500)).toEqual([5, 10]);
    expect(rankPoints("bescherung", 850)).toBe(1000);
  });
  it("Rangliste: 30-%-Schwelle = 1000 Punkte, max. 1200", () => {
    expect(rankPoints("farbenlager", 2600)).toBe(1000);
    expect(rankPoints("geschenkturm", 2550)).toBe(1000);
    expect(rankPoints("tauchgang", 420)).toBe(1000);
    expect(rankPoints("tauchgang", 210)).toBe(500);
    expect(rankPoints("farbenlager", 1300)).toBe(500);
    expect(rankPoints("bescherung", 1020)).toBe(1200);
    expect(rankPoints("geschenkturm", 5000)).toBe(1200);
  });
  it("Code enthaelt die Advent-Nummer", () => {
    expect(voucherCode("tauchgang", 10)).toBe("WAL1-10");
    expect(voucherCode("bescherung", 20)).toBe("WAL4-20");
  });
});
