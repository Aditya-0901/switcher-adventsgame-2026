/**
 * Bescherung – Szene «Schlittenfahrt»: zeichnet in allen Spielphasen, Qualitätsstufen und bei reduzierter Bewegung;
 * Flugbahn nur während eines gültigen Zugs; Deko verschiebt nie den Spielablauf; Dorf-Zeichnungen auf den Spiel-Grundrissen.
 */
import { describe, expect, it } from "vitest";
import { advance, chimney, createGame, start, tryThrow, type BState } from "@/game/bescherung.core";
import { BescherungScene, type Quality } from "@/game/bescherung.scene";
import {
  HOUSE_STYLES,
  STYLE_ORDER,
  houseSize,
  houseWindows,
  paintHouse,
} from "@/game/bescherung.village";
import { ASSETS } from "@/game/assets";
import type { WorldView } from "@/game/viewport";

/** Zeichenkontext-Attrappe, die Aufrufe zählt. */
function recorder() {
  const calls: Record<string, number> = {};
  const grad = { addColorStop: () => {} };
  const ctx = new Proxy(
    {},
    {
      get: (_t, p: string) => {
        if (p === "calls") return calls;
        if (p === "createLinearGradient" || p === "createRadialGradient") return () => grad;
        return (..._a: unknown[]) => {
          calls[p] = (calls[p] ?? 0) + 1;
        };
      },
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D & { calls: Record<string, number> };
  return ctx;
}
const VIEW: WorldView = { k: 1, ox: 0, oy: 0, left: 0, bottom: 844 };
const SHORT: WorldView = { k: 0.72, ox: 109, oy: -12, left: -151, bottom: 900 };

function busyState(): BState {
  const s = createGame(21);
  start(s);
  for (let i = 0; i < 60 * 80; i++) {
    s.lives = 3; // ohne Würfe: Herzen auffüllen, damit die Runde bis nach Wind (60 s) und Möwen (75 s) läuft
    advance(s, 1 / 60);
  }
  s.houses.forEach((h, i) => {
    h.delivered = i % 2 === 0;
    h.gold = i === 1;
    h.hitT = 0.2;
  });
  s.gulls.push({ x: 120, y: 300, vx: 80 });
  tryThrow(s, { sx: 0, sy: 0, x: -30, y: -120 });
  advance(s, 0.2);
  return s;
}

describe("Szene zeichnet ohne Fehler", () => {
  it("Start, laufende Runde mit Wind/Möwen/Gold/Beliefert, alle Qualitätsstufen, reduzierte Bewegung, kurzer Bildschirm", () => {
    const quiet = createGame(3);
    const busy = busyState();
    expect(busy.wind).not.toBe(0);
    for (const s of [quiet, busy])
      for (const quality of [0, 1, 2] as Quality[])
        for (const reduce of [false, true])
          for (const L of [VIEW, SHORT]) {
            const scene = new BescherungScene(844, 5);
            const ctx = recorder();
            scene.update(1 / 60, s, 844, s.started, reduce);
            expect(() =>
              scene.draw(ctx, { s, L, H: 844, quality, reduce, aim: null }),
            ).not.toThrow();
            expect(ctx.calls["fillRect"] ?? 0).toBeGreaterThan(10);
          }
  });

  it("Flugbahn nur während eines gültigen Zugs; kurzer oder seitlicher Zug zeigt nur den Kraftring", () => {
    const s = createGame(4);
    start(s);
    const scene = new BescherungScene(844, 5);
    const count = (aim: { sx: number; sy: number; x: number; y: number } | null) => {
      const ctx = recorder();
      scene.draw(ctx, { s, L: VIEW, H: 844, quality: 2, reduce: true, aim });
      return ctx.calls["fillRect"] ?? 0;
    };
    const none = count(null);
    const valid = count({ sx: 100, sy: 700, x: 70, y: 580 });
    const short = count({ sx: 100, sy: 700, x: 104, y: 690 });
    const sideways = count({ sx: 100, sy: 700, x: 220, y: 700 });
    expect(valid - none).toBeGreaterThan(20); // Perlen der Flugbahn
    expect(short).toBe(sideways);
    expect(short - none).toBeLessThan(5); // keine Perlen
  });

  it("Deko-Zufall und Zeichnen verändern den Spielstand nicht", () => {
    const a = createGame(9),
      b = createGame(9);
    start(a);
    start(b);
    const scene = new BescherungScene(844, 1);
    for (let i = 0; i < 600; i++) {
      advance(a, 1 / 60);
      scene.update(1 / 60, a, 844, true, false);
      scene.draw(recorder(), {
        s: a,
        L: VIEW,
        H: 844,
        quality: 0,
        reduce: false,
        aim: { sx: 0, sy: 0, x: -20, y: -120 },
      });
      advance(b, 1 / 60);
    }
    expect(a.houses.map((h) => [h.x, h.v, h.gold])).toEqual(
      b.houses.map((h) => [h.x, h.v, h.gold]),
    );
    expect(a.t).toBe(b.t);
  });
});

describe("Dorf auf den Spiel-Grundrissen", () => {
  it("sechs Stile, Nachbarn verschieden; Grundrisse und Kamine wie bisher (Spielgeometrie unverändert)", () => {
    expect(HOUSE_STYLES).toHaveLength(6);
    expect(new Set(STYLE_ORDER).size).toBe(6);
    for (const v of [0, 1, 2]) {
      expect(houseSize(v)).toEqual({
        w: ASSETS.bescherung.haeuser[v]!.w,
        h: ASSETS.bescherung.haeuser[v]!.h,
      });
      const wins = houseWindows(v);
      for (const w of wins) expect(w.x + w.w).toBeLessThanOrEqual(houseSize(v).w);
      for (let st = 0; st < 6; st++) expect(() => paintHouse(recorder(), v, st)).not.toThrow();
    }
    const s = createGame(1);
    expect([0, 1, 2].map((v) => chimney(s.geo, { x: 0, v }))).toEqual([
      { x: 76, y: 415 },
      { x: 85, y: 382 },
      { x: 71, y: 430 },
    ]);
  });
});
