/**
 * Inhalte der Startseite je Spiel: stimmen mit den eingefrorenen Spielen überein (Name, Datum, Beschreibung, Route aus
 * games.ts), «So geht's» steht wörtlich so im jeweiligen Spiel (hint=…), und die Bilder sind echte Dateien des Spiels.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GAMES } from "@/game/games";
import { HOME_GAMES, adventDateLabel, homeGame } from "@/lib/home/games-content";

const root = resolve(__dirname, "../..");

describe("Startseiten-Inhalte der vier Spiele", () => {
  it("vier Spiele in Advent-Reihenfolge, Daten direkt aus games.ts", () => {
    expect(HOME_GAMES.map((g) => g.game)).toEqual(GAMES);
    expect(HOME_GAMES.map((g) => g.game.slug)).toEqual([
      "tauchgang",
      "farbenlager",
      "geschenkturm",
      "bescherung",
    ]);
  });

  it.each(HOME_GAMES.map((g) => [g.game.slug, g] as const))(
    "%s: Anleitung wörtlich aus dem Spiel (hint=…)",
    (slug, g) => {
      const source = readFileSync(resolve(root, `src/routes/spiel.${slug}.tsx`), "utf8");
      const hint = /hint=\{?[`"]([^`"]+)/.exec(source)?.[1] ?? "";
      expect(hint.length).toBeGreaterThan(20);
      expect(g.howTo.length).toBeGreaterThanOrEqual(2);
      for (const step of g.howTo) expect(hint).toContain(step);
      if (g.keyboard) expect(source).toContain(g.keyboard);
    },
  );

  it.each(HOME_GAMES.map((g) => [g.game.slug, g] as const))(
    "%s: echte Spielszene vorhanden (WebP unter public/assets/07_Startseite)",
    (slug, g) => {
      expect(g.art.src).toBe(`/assets/07_Startseite/screen_${slug}.webp`);
      const file = resolve(root, "public", g.art.src.slice(1));
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(10_000);
      expect(readFileSync(file).subarray(8, 12).toString("ascii")).toBe("WEBP");
    },
  );

  it("Beschreibungen entsprechen den Vorgaben (aus games.ts)", () => {
    expect(homeGame("tauchgang")!.game.short).toMatch(/Eis.*Produkte.*Luft/);
    expect(homeGame("farbenlager")!.game.short).toMatch(/Förderband.*Farbkiste/);
    expect(homeGame("geschenkturm")!.game.short).toMatch(/Pakete.*Rücken des Wals/);
    expect(homeGame("bescherung")!.game.short).toMatch(/Schlitten.*Kamine/);
  });

  it("Datum ausgeschrieben, unabhängig von der Gerätesprache", () => {
    expect(HOME_GAMES.map((g) => adventDateLabel(g.game))).toEqual([
      "29. November 2026",
      "6. Dezember 2026",
      "13. Dezember 2026",
      "20. Dezember 2026",
    ]);
  });

  it("Startseite enthält keine erfundene Rangliste mehr", () => {
    const start = readFileSync(resolve(root, "src/routes/start.tsx"), "utf8");
    expect(start).not.toMatch(/fakeRank|const FAKE|Nina M\./);
  });
});
