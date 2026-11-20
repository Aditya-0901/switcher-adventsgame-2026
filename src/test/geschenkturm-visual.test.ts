/**
 * Geschenkturm – Erscheinungsbild «Hafen-Geschenkwerkstatt»: Geschenk-Mischung (inkl. Original-Paket), Deko mit eigenem
 * Zufall, reduzierte Bewegung, aus dem Spielstand abgeleitete Effekte, Zeichnen in allen Spielphasen.
 */
import { describe, expect, it } from "vitest";
import { GIFT_DESIGNS, giftDesign } from "@/game/geschenkturm.gifts";
import { Decor } from "@/game/geschenkturm.decor";
import { GeschenkturmScene } from "@/game/geschenkturm.scene";
import { createState, randomFor, tap, update, type Events } from "@/game/geschenkturm.core";
import { botWorld, predictDrop } from "@/sim/geschenkturm-bot";

/** Canvas-Attrappe: jede Methode existiert und gibt wieder eine Attrappe zurück. */
const fakeCtx = (): CanvasRenderingContext2D =>
  new Proxy(function () {}, {
    get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : fakeCtx()),
    apply: () => fakeCtx(),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;

const DT = 1 / 60;

describe("Geschenke: Papier-Designs und Original-Paket gemischt", () => {
  it("sieben Designs, eines davon das Original paket.png; jede Folge von 7 Geschenken nutzt alle", () => {
    expect(GIFT_DESIGNS).toHaveLength(7);
    expect(GIFT_DESIGNS.filter((d) => d.kind === "paket")).toHaveLength(1);
    for (const delivery of [1, 2, 5])
      expect(new Set(Array.from({ length: 7 }, (_, i) => giftDesign(i, delivery))).size).toBe(7);
    expect(giftDesign(3, 2)).toBe(giftDesign(3, 2)); // stabil
  });
});

describe("Deko: eigener Zufall, begrenzt, reduzierte Bewegung", () => {
  it("normal: Vögel und springende Fische erscheinen gelegentlich und verschwinden wieder (Listen bleiben klein)", () => {
    const d = new Decor(false);
    let birds = 0,
      fish = 0,
      maxB = 0,
      maxF = 0;
    for (let t = 0; t < 120; t += DT) {
      d.update(DT);
      if (d.birds.length) birds++;
      if (d.fish.length) fish++;
      maxB = Math.max(maxB, d.birds.length);
      maxF = Math.max(maxF, d.fish.length);
    }
    expect(birds).toBeGreaterThan(0);
    expect(fish).toBeGreaterThan(0);
    expect(maxB).toBeLessThanOrEqual(4);
    expect(maxF).toBeLessThanOrEqual(2);
    expect(d.t).toBeGreaterThan(119);
  });

  it("reduzierte Bewegung: keine Vögel/Fische, Deko-Zeit steht still (Schnee, Nordlicht, Lichter ruhen)", () => {
    const d = new Decor(true);
    for (let t = 0; t < 60; t += DT) d.update(DT);
    expect(d.birds).toEqual([]);
    expect(d.fish).toEqual([]);
    expect(d.t).toBe(0);
    const ys = d.flakes.map((f) => f.y);
    d.update(1);
    expect(d.flakes.map((f) => f.y)).toEqual(ys);
  });
});

/** Ein Spiel mit Szene: perfekte Landungen per Vorhersage, Effekte protokolliert. */
function playWithScene(seed: number, reduce = false, drops = 8) {
  const w = botWorld();
  const rnd = randomFor(seed);
  const s = createState(w, rnd);
  const ev: Events = {};
  const scene = new GeschenkturmScene(reduce);
  const ctx = fakeCtx();
  const kinds = new Set<string>();
  tap(s, w, ev);
  let landed = 0;
  for (let i = 0; i < 60 * 60 && landed < drops; i++) {
    if (s.mode === "swing" && predictDrop(s, w, rnd)?.kind === "perfect") {
      tap(s, w, ev);
      landed++;
    }
    update(s, w, DT, rnd, ev);
    scene.update(DT, s, w);
    scene.render(ctx, s, w, 844, 1);
    for (const f of scene.fx) kinds.add(f.kind);
  }
  for (let i = 0; i < 60 * 4; i++) {
    update(s, w, DT, rnd, ev);
    scene.update(DT, s, w);
    scene.render(ctx, s, w, 844, 1);
    for (const f of scene.fx) kinds.add(f.kind);
  }
  return { s, kinds };
}

describe("Szene: Effekte aus dem Spielstand, ohne das Spiel zu verändern", () => {
  it("perfekte Lieferung: Landepuff, Perfekt-Stern und Feier; Zeichnen in allen Phasen ohne Fehler", () => {
    const { s, kinds } = playWithScene(5);
    expect(s.delivery).toBe(2);
    expect([...kinds].sort()).toEqual(["burst", "party", "puff"]);
  });

  it("die Szene verbraucht keinen Spiel-Zufall: gleicher Spielverlauf mit und ohne Szene", () => {
    const withScene = playWithScene(9).s;
    const w = botWorld();
    const rnd = randomFor(9);
    const s = createState(w, rnd);
    tap(s, w, {});
    let landed = 0;
    for (let i = 0; i < 60 * 60 && landed < 8; i++) {
      if (s.mode === "swing" && predictDrop(s, w, rnd)?.kind === "perfect") {
        tap(s, w, {});
        landed++;
      }
      update(s, w, DT, rnd, {});
    }
    for (let i = 0; i < 60 * 4; i++) update(s, w, DT, rnd, {});
    expect(JSON.stringify(withScene)).toBe(JSON.stringify(s));
  });

  it("Fehlwurf: Wal-Reaktion «!»; reduzierte Bewegung: Effekte kürzer", () => {
    const w = botWorld();
    const rnd = randomFor(13);
    const s = createState(w, rnd);
    const scene = new GeschenkturmScene(true);
    tap(s, w, {});
    const ctx = fakeCtx();
    let alarm = false;
    for (let i = 0; i < 60 * 20 && !alarm; i++) {
      if (s.mode === "swing" && s.tower.length === 0 && predictDrop(s, w, rnd)?.kind !== "miss")
        tap(s, w, {});
      else if (s.mode === "swing" && s.tower.length && predictDrop(s, w, rnd)?.kind === "miss")
        tap(s, w, {});
      update(s, w, DT, rnd, {});
      scene.update(DT, s, w);
      scene.render(ctx, s, w, 700, 2);
      alarm = scene.fx.some((f) => f.kind === "alarm");
    }
    expect(alarm).toBe(true);
    // reduziert: «!» höchstens 0.6 × 1.3 s sichtbar
    let frames = 0;
    while (scene.fx.some((f) => f.kind === "alarm") && frames < 200) {
      update(s, w, DT, rnd, {});
      scene.update(DT, s, w);
      frames++;
    }
    expect(frames * DT).toBeLessThanOrEqual(0.6 * 1.3 + DT);
  });
});
