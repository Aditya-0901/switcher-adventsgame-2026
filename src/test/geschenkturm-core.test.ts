import { describe, expect, it } from "vitest";
import {
  PIECE_R,
  SUBSTEP,
  WHALE,
  WHALE_SCALE,
  bodyCentre,
  contact,
  createState,
  dropContactPoint,
  hanging,
  hangingRot,
  hudCount,
  randomFor,
  seededRng,
  surfaceY,
  tap,
  towerFrame,
  towerToWorld,
  update,
  whaleTopY,
  worldToWhale,
  type Events,
  type SeededRandom,
} from "@/game/geschenkturm.core";
import {
  PERFECT_WINDOW,
  deliveryBonus,
  packagesFor,
  POINTS_OK,
  POINTS_PERFECT,
  trolleyOffset,
} from "@/game/geschenkturm.config";
import { landing } from "@/game/stacking";
import { geschenkturmLayout, stageDims } from "@/game/viewport";
import { botWorld, playBot, predictDrop, supportCentre } from "@/sim/geschenkturm-bot";
import { GESCHENKTURM_FIN } from "@/sim/geschenkturm-fin";
import { GT_SIGMA_MS, reseed, sampleGeschenkturm } from "@/sim/calibrate";

const DT = 1 / 60;

/** Spielstand mit Ereignis-Protokoll; erstes Tippen startet. */
function setup(seed = 1) {
  const w = botWorld();
  const rnd = randomFor(seed);
  const s = createState(w, rnd);
  const log: string[] = [];
  let gameOvers = 0,
    roundEnds = 0;
  const ev: Events = {
    sfx: (n) => log.push(`sfx:${n}`),
    toast: (t) => log.push(t),
    gameOver: () => {
      gameOvers++;
    },
    roundEnd: () => {
      roundEnds++;
    },
  };
  tap(s, w, ev);
  return { s, w, rnd, ev, log, gameOvers: () => gameOvers, roundEnds: () => roundEnds };
}
type G = ReturnType<typeof setup>;

/** Warten (Frames simulieren), bis die Vorhersage `want` erfüllt, dann tippen und bis zum Ende des Falls rechnen. */
function dropWhen(g: G, want: (p: NonNullable<ReturnType<typeof predictDrop>>) => boolean) {
  for (let i = 0; i < 60 * 20; i++) {
    const p = predictDrop(g.s, g.w, g.rnd);
    if (p && want(p)) {
      tap(g.s, g.w, g.ev);
      while (g.s.mode === "drop") update(g.s, g.w, DT, g.rnd, g.ev);
      return p;
    }
    update(g.s, g.w, DT, g.rnd, g.ev);
  }
  throw new Error("kein passender Moment gefunden");
}
const perfectDrop = (g: G) => dropWhen(g, (p) => p.kind === "perfect" && Math.abs(p.offset) < 2);
const runFor = (g: G, sec: number) => {
  for (let t = 0; t < sec; t += DT) update(g.s, g.w, DT, g.rnd, g.ev);
};
/** Turm aus n geraden Paketen direkt setzen (für Sequenz-Tests). */
const stack = (g: G, n: number, dx = 0) => {
  const c = supportCentre(g.s, g.w);
  g.s.baseY = g.w.back.y;
  g.s.tower = Array.from({ length: n }, (_, i) => ({ cx: c + i * dx, w: 90 }));
};

describe("Geschenkturm-Kern: Welt und Start", () => {
  it("vermessene Flosse wie im Browser: x 142 … 261.2, y 664.8, Aufhängung über der Flossenmitte", () => {
    const w = botWorld();
    expect(w.back.l).toBeCloseTo(WHALE.x + GESCHENKTURM_FIN.l * WHALE_SCALE, 9);
    expect([w.back.l, w.back.r, w.back.y].map((v) => Math.round(v * 10) / 10)).toEqual([
      142, 261.2, 664.8,
    ]);
    expect(w.anchorHome.x).toBeCloseTo(201.6, 9);
    expect(w.anchor.x).toBe(w.anchorHome.x);
  });

  it("Layout aus viewport.ts: 844 → Aufhängung 170, Seil 100, Luft 140, Schwerkraft 2000", () => {
    const w = botWorld(844);
    const l = geschenkturmLayout(stageDims("geschenkturm", 844));
    expect({ shift: w.shift, y: w.anchor.y, rope: w.minRope, gap: w.minGap, g: w.gravity }).toEqual(
      {
        shift: l.shift,
        y: l.anchorY,
        rope: l.minRope,
        gap: l.minGap,
        g: l.gravity,
      },
    );
    expect(w.anchor.y).toBe(170);
  });

  it("erstes Tippen startet nur; zweites lässt fallen; während des Falls und nach Spielende wird nicht getippt", () => {
    const g = setup(3);
    expect(g.s.started).toBe(true);
    expect(g.s.mode).toBe("swing");
    expect(g.log).toEqual([]);
    update(g.s, g.w, DT, g.rnd, g.ev);
    expect(tap(g.s, g.w, g.ev)).toBe(true);
    expect(g.s.mode).toBe("drop");
    expect(g.log).toEqual(["sfx:drop"]);
    expect(tap(g.s, g.w, g.ev)).toBe(false);
    g.s.over = true;
    g.s.mode = "swing";
    expect(tap(g.s, g.w, g.ev)).toBe(false);
  });

  it("gleicher Seed → identischer Spielverlauf; anderer Seed → andere Pendelphase", () => {
    const a = playBot({ seed: 11, maxT: 40, precision: 3 });
    const b = playBot({ seed: 11, maxT: 40, precision: 3 });
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
    expect(a.events).toEqual(b.events);
    const c = createState(botWorld(), randomFor(12));
    expect(c.phase).not.toBe(createState(botWorld(), randomFor(11)).phase);
  }, 20_000);
});

describe("Geschenkturm-Kern: Punkte, Herzen, Lieferungen", () => {
  it("Punkte aus der Konfiguration: perfekt 20 (< 6 px), versetzt 5, daneben 0 (eine Quelle)", () => {
    expect([POINTS_PERFECT, POINTS_OK, PERFECT_WINDOW]).toEqual([20, 5, 6]);
    const sup = { l: -36, r: 36 };
    expect(landing(0, sup).points).toBe(POINTS_PERFECT);
    expect(landing(5.99, sup).points).toBe(POINTS_PERFECT);
    expect(landing(6, sup).points).toBe(POINTS_OK);
    expect(landing(20, sup).points).toBe(POINTS_OK);
    expect(landing(37, sup).points).toBe(0);
  });

  it("perfekte Landung: +20, Funken, Serie +1; versetzte Landung: +5, Serie 0", () => {
    const g = setup(21);
    perfectDrop(g);
    expect(g.s.score).toBe(20);
    expect(g.s.perfectStreak).toBe(1);
    expect(g.s.sparkles.length).toBe(6);
    expect(g.log).toContain("Perfekt! +20");
    dropWhen(g, (p) => p.kind === "ok");
    expect(g.s.score).toBe(25);
    expect(g.s.perfectStreak).toBe(0);
    expect(g.s.tower.length).toBe(2);
  });

  it("Lieferung 1 komplett perfekt: 8 × 20 + 2 × «Herzen voll +20» + Bonus 30 = 230, danach Lieferung 2 mit leerem Turm", () => {
    const g = setup(5);
    for (let i = 0; i < 8; i++) perfectDrop(g);
    expect(g.s.mode).toBe("leave");
    expect(g.s.score).toBe(8 * 20 + 2 * 20 + deliveryBonus(1));
    expect(g.log.filter((t) => t === "Herzen voll +20").length).toBe(2);
    expect(g.log).toContain("Lieferung komplett! +30");
    expect(hudCount(g.s)).toBe(8);
    runFor(g, 3.5);
    expect(g.s.delivery).toBe(2);
    expect(g.s.tower).toEqual([]);
    expect(g.s.mode).toBe("swing");
    expect(g.s.whaleDx).toBe(0);
  });

  it("4 perfekte Landungen in Folge bei 2 Herzen: +1 Herz (kein Bonus)", () => {
    const g = setup(8);
    g.s.lives = 2;
    for (let i = 0; i < 4; i++) perfectDrop(g);
    expect(g.s.lives).toBe(3);
    expect(g.s.score).toBe(80);
    expect(g.log).toContain("+1 Herz");
  });

  it("gleiche Punkte auf 640, 844 und 932 px Bildschirmhöhe (gleiche Fallzeit, gleiche Regeln)", () => {
    const scores = [640, 844, 932].map((H) => playBot({ seed: 3, H, untilDelivery: 1 }).s.score);
    expect(scores).toEqual([230, 230, 230]);
  });
});

describe("Geschenkturm-Kern: späte Lieferungen, 10er- und 12er-Türme", () => {
  it("Lieferungen 3–4: 10er-Türme mit Laufkatze, Bonus 90 und 120", () => {
    const r = playBot({ seed: 4, startDelivery: 3, untilDelivery: 4 });
    expect(packagesFor(3)).toBe(10);
    expect(r.maxTower).toBe(10);
    expect(r.deliveriesCompleted).toBe(2);
    expect(r.events).toContain("Lieferung komplett! +90");
    expect(r.events).toContain("Lieferung komplett! +120");
    expect(r.collapses + r.misses).toBe(0);
    expect(r.s.delivery).toBe(5);
  });

  it("Lieferungen 5–6: 12er-Türme mit Böen und ±40-px-Laufkatze bleiben bei genauem Stapeln stehen", () => {
    const r = playBot({ seed: 2, startDelivery: 5, untilDelivery: 6 });
    expect(packagesFor(5)).toBe(12);
    expect(r.maxTower).toBe(12);
    expect(r.deliveriesCompleted).toBe(2);
    expect(r.events).toContain("Lieferung komplett! +150");
    expect(r.events).toContain("Lieferung komplett! +180");
    expect(r.collapses).toBe(0);
    expect(r.landings).toBe(24);
    expect(r.perfects).toBe(r.landings);
    expect(r.gameOverCalls).toBe(0);
    expect(r.gustSeen).toBe(true);
    expect(r.allFinite).toBe(true);
  });

  it("Laufkatze: Aufhängung fährt erst ab Lieferung 3 (±25), ab 5 ±40 px", () => {
    const span = (d: number) => {
      const g = setup(6);
      g.s.delivery = d;
      let lo = Infinity,
        hi = -Infinity;
      for (let t = 0; t < 5; t += DT) {
        update(g.s, g.w, DT, g.rnd, g.ev);
        lo = Math.min(lo, g.w.anchor.x - g.w.anchorHome.x);
        hi = Math.max(hi, g.w.anchor.x - g.w.anchorHome.x);
      }
      return [Math.round(lo), Math.round(hi)];
    };
    expect(span(2)).toEqual([0, 0]);
    expect(span(3)).toEqual([-25, 25]);
    expect(span(5)).toEqual([-40, 40]);
    expect(trolleyOffset(5, 1.25)).toBeCloseTo(40);
  });

  it("Böen nur ab Lieferung 4", () => {
    const gusts = (d: number) => {
      const g = setup(9);
      g.s.delivery = d;
      let seen = false;
      for (let t = 0; t < 20; t += DT) {
        update(g.s, g.w, DT, g.rnd, g.ev);
        if (g.s.gustT > 0) seen = true;
      }
      return seen;
    };
    expect(gusts(3)).toBe(false);
    expect(gusts(4)).toBe(true);
  });
});

describe("Fix 1 – eine massgebliche Landerechnung (Vorhersage = Kollision = Wertung = Bild)", () => {
  it("Vorhersage und tatsächliche Landung sind identisch (gleiche Funktion, gleicher Ablauf)", () => {
    for (const seed of [1, 2, 3, 4]) {
      const g = setup(seed);
      for (let i = 0; i < 5; i++) {
        const p = dropWhen(g, (q) => q.kind !== "miss");
        expect(g.s.tower.at(-1)!.cx).toBe(p.cx);
      }
    }
  });

  it("an der Kontaktstelle sitzt das gezeichnete Paket genau dort, wo das fallende Paket aufsetzt (< 0.02 px)", () => {
    for (const [seed, d, n] of [
      [1, 1, 0],
      [2, 3, 3],
      [3, 6, 7],
    ] as const) {
      const g = setup(seed);
      g.s.delivery = d;
      stack(g, n);
      // auf einen Moment warten, der sicher landet, dann in sehr kleinen Schritten fallen lassen
      for (let i = 0; i < 1200 && predictDrop(g.s, g.w, g.rnd)?.kind === "miss"; i++)
        update(g.s, g.w, DT, g.rnd, g.ev);
      tap(g.s, g.w, g.ev);
      while (g.s.mode === "drop") update(g.s, g.w, 1e-4, g.rnd, g.ev);
      expect(g.s.tower.length).toBe(n + 1);
      const b = g.s.tower.at(-1)!;
      const bottomLocalY = n ? g.s.baseY - n * ((90 * 96) / 112) * (0.84 - 0.28) : g.s.baseY;
      const drawnBottom = towerToWorld(towerFrame(g.s, g.w), b.cx, bottomLocalY);
      const touched = dropContactPoint(g.s); // Lage des fallenden Pakets beim Aufsetzen
      expect(Math.hypot(drawnBottom.x - touched.x, drawnBottom.y - touched.y)).toBeLessThan(0.02);
    }
  });

  it("Kollision stoppt exakt auf der Auflage, auch auf der unebenen Flosse; vorher nie darunter", () => {
    const g = setup(7);
    tap(g.s, g.w, g.ev);
    while (g.s.mode === "drop") {
      expect(contact(g.s, g.w).gap).toBeGreaterThan(0);
      update(g.s, g.w, 1e-4, g.rnd, g.ev);
    }
    // erstes Paket: Kontaktpunkt beim Aufsetzen liegt auf der Flossenkontur unter seiner Grundfläche
    const onFin = contact({ ...g.s, tower: [] }, g.w);
    expect(Math.abs(onFin.gap)).toBeLessThan(0.02);
  });

  it("gewertet wird, was man sieht: Mensch-Modell ohne Zeitfehler landet im Median < 3 px neben der Mitte", () => {
    for (const seed of [1, 2]) {
      const r = playBot({ seed, policy: "human", sigmaMs: 0, immortal: true, maxT: 120 });
      const sorted = [...r.offsets].sort((a, b) => a - b);
      // Rest: Tippen wirkt im nächsten 60-fps-Bild (bis 16.7 ms später ≈ bis 4 px bei schnellem Pendel)
      expect(sorted[Math.floor(sorted.length / 2)]!).toBeLessThan(3);
      expect(r.perfects / r.landings).toBeGreaterThan(0.85);
    }
  });
});

describe("Fix 5 – Drehung beim Loslassen bleibt erhalten", () => {
  it("beim Loslassen exakt die Lage am Seil; im Fall dreht es zur Turmneigung, Rest bei der Landung < 0.02 rad", () => {
    const g = setup(31);
    // auf einen Moment mit deutlichem Seilwinkel warten
    for (let i = 0; i < 600 && Math.abs(hangingRot(hanging(g.s, g.w).a)) < 0.12; i++)
      update(g.s, g.w, DT, g.rnd, g.ev);
    const h = hanging(g.s, g.w);
    const r = hangingRot(h.a);
    expect(Math.abs(r)).toBeGreaterThan(0.12);
    const c = bodyCentre(h.x, h.y - g.s.cam - g.w.shift, r, 90);
    tap(g.s, g.w, g.ev);
    expect(g.s.drop.rot).toBe(r);
    expect(g.s.drop.x).toBeCloseTo(c.x, 9);
    expect(g.s.drop.y).toBeCloseTo(c.y, 9);
    let prev = Math.abs(g.s.drop.rot);
    let residual = Infinity;
    while (g.s.mode === "drop") {
      const f = towerFrame(g.s, g.w);
      residual = Math.abs(g.s.drop.rot - (f.a + f.lean));
      expect(Math.abs(g.s.drop.rot)).toBeLessThanOrEqual(prev + 0.002);
      prev = Math.abs(g.s.drop.rot);
      update(g.s, g.w, DT, g.rnd, g.ev);
    }
    expect(residual).toBeLessThan(0.02);
  });
});

/** Trümmer-Invarianten je Schritt: nie im Wal, Zahl der Pakete sinkt nur durch Spritzer. */
function watchSequence(g: G, maxSec = 7) {
  const out = {
    steps: 0,
    splashX: [] as number[],
    penetrations: 0,
    vanished: 0,
    reacted: false,
    sec: 0,
  };
  let bodies = g.s.tower.length + g.s.pieces.length;
  let splashed = 0;
  const ev: Events = {
    ...g.ev,
    sfx: (n) => {
      if (n === "splash") splashed++;
      g.ev.sfx?.(n);
    },
  };
  for (let t = 0; t < maxSec && g.s.mode === "topple"; t += DT) {
    splashed = 0;
    update(g.s, g.w, DT, g.rnd, ev);
    out.steps++;
    out.sec = t + DT;
    if (Math.abs(g.s.reactY) > 0.5 || Math.abs(g.s.reactA) > 0.002) out.reacted = true;
    // genau ein Spritzer-Ereignis je Paket, das ins Wasser fällt; neue Spritzer stehen am Ende der Liste
    const newSplashes = splashed ? g.s.splashes.slice(-splashed) : [];
    for (const sp of newSplashes) out.splashX.push(sp.x);
    if (g.s.mode !== "topple") break;
    const now = g.s.tower.length + g.s.pieces.length;
    if (bodies - now !== newSplashes.length) out.vanished++;
    bodies = now;
    const f = towerFrame(g.s, g.w);
    for (const p of g.s.pieces) {
      if (!p.flicked) continue;
      const q = worldToWhale(f, p.x, p.y);
      const top = whaleTopY(g.w, q.x);
      if (top != null && q.y + PIECE_R > top + 1.5) out.penetrations++;
    }
  }
  return out;
}

describe("Fix 3 – daneben: Paket fällt sichtbar ins Wasser, nie durch den Wal", () => {
  it("−1 Herz, Serie 0, Restturm kippt als Ganzes, alles landet im sichtbaren Wasser links vom Wal, Wal zuckt", () => {
    const g = setup(13);
    perfectDrop(g);
    perfectDrop(g);
    g.log.length = 0;
    dropWhen(g, (p) => p.kind === "miss");
    expect(g.s.lives).toBe(2);
    expect(g.s.perfectStreak).toBe(0);
    expect(g.s.mode).toBe("topple");
    expect(g.s.pieces.length).toBe(1);
    expect(g.log).toContain("Daneben!");
    expect(g.s.tower.length).toBe(2); // bleibt zunächst stehen
    const w = watchSequence(g);
    expect(w.penetrations).toBe(0);
    expect(w.vanished).toBe(0);
    expect(w.reacted).toBe(true);
    expect(w.splashX.length).toBe(3);
    for (const x of w.splashX) expect(x).toBeGreaterThanOrEqual(0);
    expect(g.log.filter((t) => t === "sfx:splash").length).toBeGreaterThanOrEqual(1);
    expect(g.s.mode).toBe("swing");
    expect(g.s.tower).toEqual([]);
    expect(g.s.pieces).toEqual([]);
    expect(g.s.delivery).toBe(1);
    expect(g.s.score).toBe(40);
    expect(g.s.lives).toBe(2); // genau ein Herz
  });

  it("Fehlwürfe aus allen Lagen (links, rechts über dem Rücken, hohe Türme, späte Lieferungen): nie im Wal, Spritzer im Bild", () => {
    let impacts = 0,
      cases = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const n of [0, 1, 4, 9]) {
        for (const side of [-1, 1]) {
          const g = setup(seed * 10 + n);
          g.s.delivery = 1 + (seed % 6);
          stack(g, n);
          try {
            dropWhen(g, (p) => p.kind === "miss" && p.side === side);
          } catch {
            continue; // in dieser Lage gibt es keinen Fehlwurf zu dieser Seite
          }
          cases++;
          const before = g.s.pieces[0]!;
          const w = watchSequence(g);
          if (w.reacted) impacts++;
          expect(w.penetrations).toBe(0);
          expect(w.vanished).toBe(0);
          expect(w.splashX.length).toBe(n + 1);
          for (const x of w.splashX) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(390);
            // Spritzer nie mitten auf dem Wal: links vom Schwanz oder rechts hinter der Nase
            expect(x < WHALE.x || x > WHALE.x + WHALE.w).toBe(true);
          }
          expect(before.n).toBe(0);
          expect(g.s.mode).toBe("swing");
        }
      }
    }
    expect(cases).toBeGreaterThan(20);
    expect(impacts).toBeGreaterThan(0);
  }, 30_000);
});

describe("Fix 4 – Einsturz: Turm kippt sichtbar, nichts verschwindet schlagartig", () => {
  it("Schwerpunkt über der Kante → kippt ab der Ebene, −1 Herz, jedes Paket fällt ins Wasser, dann neue Lieferung", () => {
    const g = setup(17);
    stack(g, 3, 25);
    g.log.length = 0;
    update(g.s, g.w, DT, g.rnd, g.ev);
    expect(g.s.mode).toBe("topple");
    expect(g.s.tipLevel).toBe(1);
    expect(g.s.tower.length).toBe(1);
    expect(g.s.pieces.length).toBe(2);
    expect(g.s.lives).toBe(2);
    expect(g.log).toEqual(expect.arrayContaining(["sfx:wobble", "Der Turm kippt!"]));
    const w = watchSequence(g);
    expect(w.vanished).toBe(0);
    expect(w.penetrations).toBe(0);
    expect(w.splashX.length).toBe(3);
    expect(w.sec).toBeLessThan(6);
    expect(g.s.mode).toBe("swing");
    expect(g.s.tower).toEqual([]);
    expect(g.s.lives).toBe(2);
  });

  it("hoher 12er-Turm kippt: Sequenz endet erst, wenn alle 12 Pakete im Wasser sind; kein zweites Herz, kein zweiter Neustart", () => {
    const g = setup(23);
    g.s.delivery = 6;
    stack(g, 9, 0);
    g.s.tower.push(...[1, 2, 3].map((k) => ({ cx: g.s.tower[0]!.cx + 26 * k, w: 90 })));
    const resets: number[] = [];
    const lives0 = g.s.lives;
    update(g.s, g.w, DT, g.rnd, g.ev);
    expect(g.s.mode).toBe("topple");
    const w = watchSequence(g);
    resets.push(g.s.tower.length);
    expect(w.vanished).toBe(0);
    expect(w.penetrations).toBe(0);
    expect(w.splashX.length).toBe(12);
    expect(g.s.lives).toBe(lives0 - 1);
    expect(g.log.filter((t) => t === "Der Turm kippt!").length).toBe(1);
    expect(g.s.mode).toBe("swing");
  });

  it("letztes Herz verloren: Spielende genau einmal, Ergebnis erst nach der Sequenz, danach kein Tippen mehr", () => {
    const g = setup(19);
    perfectDrop(g);
    perfectDrop(g);
    g.s.lives = 1;
    dropWhen(g, (p) => p.kind === "miss");
    expect(g.s.over).toBe(true);
    expect(g.s.lives).toBe(0);
    expect(g.gameOvers()).toBe(1);
    expect(g.roundEnds()).toBe(0); // Sequenz läuft noch
    watchSequence(g);
    expect(g.roundEnds()).toBe(1);
    expect(g.gameOvers()).toBe(1);
    expect(tap(g.s, g.w, g.ev)).toBe(false);
  });
});

describe("Fix 6 – Bildrate: gleiche Ergebnisse bei 30, 60, 144 und 240 fps", () => {
  /**
   * Gleiches Spiel, gleiche Tipp-Zeitpunkte (Spielzeit), verschiedene Bildzeiten (auch unregelmässig).
   * Ohne `taps` wählt die Referenz (60 fps) gute Momente per Vorhersage und gibt sie zurück.
   */
  function playAt(frame: (i: number) => number, taps?: number[]) {
    const g = setup(41);
    g.s.delivery = 4; // Wellen, Laufkatze und Böen aktiv
    const END = 25;
    let lastLen = 0;
    const chosen: number[] = [];
    const landed: number[] = [];
    let k = 0,
      i = 0;
    while (g.s.t < END - 1e-9) {
      if (
        !taps &&
        chosen.length < 10 &&
        g.s.mode === "swing" &&
        predictDrop(g.s, g.w, g.rnd)?.kind === "perfect"
      ) {
        chosen.push(g.s.t);
        tap(g.s, g.w, g.ev);
      }
      const next = taps?.[k];
      let dt = Math.min(frame(i++), END - g.s.t); // alle Läufe enden genau bei 25 s
      if (next !== undefined && g.s.t + dt >= next) dt = next - g.s.t;
      update(g.s, g.w, dt, g.rnd, g.ev);
      if (next !== undefined && g.s.t >= next - 1e-9) {
        tap(g.s, g.w, g.ev);
        k++;
      }
      if (g.s.tower.length && g.s.tower.length !== lastLen) landed.push(g.s.tower.at(-1)!.cx);
      lastLen = g.s.tower.length;
    }
    return {
      chosen,
      landed,
      score: g.s.score,
      lives: g.s.lives,
      lean: g.s.lean,
      cam: g.s.cam,
      t: g.s.t,
    };
  }
  it("Landepunkte < 0.05 px, Punkte/Herzen gleich, Neigung und Kamera gleich", () => {
    const ref = playAt(() => 1 / 60);
    expect(ref.landed.length).toBe(10);
    expect(ref.t).toBeCloseTo(25, 9);
    const replay = playAt(() => 1 / 60, ref.chosen);
    replay.landed.forEach((x, j) => expect(Math.abs(x - ref.landed[j]!)).toBeLessThan(1e-9)); // gleiche Bildzeit
    for (const f of [
      () => 1 / 30,
      () => 1 / 144,
      () => 1 / 240,
      (i: number) => [1 / 50, 1 / 90, 1 / 33][i % 3]!,
    ]) {
      const r = playAt(f, ref.chosen);
      expect(r.landed.length).toBe(ref.landed.length);
      r.landed.forEach((x, j) => expect(Math.abs(x - ref.landed[j]!)).toBeLessThan(0.05));
      expect(r.score).toBe(ref.score);
      expect(r.lives).toBe(ref.lives);
      expect(Math.abs(r.lean - ref.lean)).toBeLessThan(1e-3);
      expect(Math.abs(r.cam - ref.cam)).toBeLessThan(0.05);
    }
  }, 30_000);
  it("Teilschritte sind höchstens 1/240 s", () => {
    expect(SUBSTEP).toBeCloseTo(1 / 240, 12);
  });
});

describe("Fix 8 – Deko-Zufall getrennt vom Spiel-Zufall", () => {
  it("anderer Deko-Zufall: gleicher Spielablauf (Punkte, Landepunkte, Böen), aber andere Wolken/Funken", () => {
    const run = (deco: number) => {
      const w = botWorld();
      const rnd: SeededRandom = { game: seededRng(77), deco: seededRng(deco) };
      const s = createState(w, rnd);
      const ev: Events = {};
      tap(s, w, ev);
      s.delivery = 4; // mit Böen
      const sparkleX: number[] = [];
      for (let k = 0; k < 6; k++) {
        for (let i = 0; i < 600; i++) {
          const p = predictDrop(s, w, rnd);
          if (p && p.kind === "perfect") break;
          update(s, w, DT, rnd, ev);
        }
        tap(s, w, ev);
        while (s.mode === "drop") update(s, w, DT, rnd, ev);
        sparkleX.push(...s.sparkles.map((sp) => sp.x));
      }
      for (let i = 0; i < 60 * 60; i++) update(s, w, DT, rnd, ev);
      return { s, sparkleX };
    };
    const a = run(1),
      b = run(2);
    expect(a.s.score).toBe(b.s.score);
    expect(a.s.tower.map((x) => x.cx)).toEqual(b.s.tower.map((x) => x.cx));
    expect(a.s.gustDir).toBe(b.s.gustDir);
    expect(a.s.nextGust).toBe(b.s.nextGust);
    expect(a.sparkleX).not.toEqual(b.sparkleX);
    expect(a.s.clouds.map((c) => c.x)).not.toEqual(b.s.clouds.map((c) => c.x));
  });
});

describe("Fix 9 – Gutschein-Kalibrierung spielt den echten Spielkern", () => {
  it("eine Kalibrier-Partie ist genau eine Bot-Partie im echten Kern (gleicher Startwert → gleiche Punkte)", () => {
    reseed(123);
    const sample = sampleGeschenkturm("good");
    const seed = Math.floor((((123 * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 ** 31);
    const direct = playBot({ seed, policy: "human", sigmaMs: GT_SIGMA_MS.good, maxT: 900 });
    expect(sample.score).toBe(direct.s.score);
    expect(sample.duration).toBe(direct.seconds);
    expect(sample.score).toBeGreaterThan(0);
  }, 20_000);
});

describe("Geschenkturm-Kern: Dauerlauf", () => {
  it("10 Minuten (Bot, Herzen aufgefüllt): nichts wächst, keine ungültigen Werte, Lieferungen laufen weiter", () => {
    const r = playBot({ seed: 9, policy: "human", sigmaMs: 10, immortal: true, maxT: 600 });
    expect(r.seconds).toBeGreaterThanOrEqual(600);
    expect(r.allFinite).toBe(true);
    expect(r.maxTower).toBeLessThanOrEqual(12);
    expect(r.maxPieces).toBeLessThanOrEqual(12);
    expect(r.maxSplashes).toBeLessThanOrEqual(14);
    expect(r.maxSparkles).toBeLessThanOrEqual(30);
    expect(r.deliveriesCompleted).toBeGreaterThan(8);
    expect(r.s.clouds.every((c) => c.x > -200 && c.x < 600)).toBe(true);
  }, 60_000);

  it("Mensch-Modell (σ 40 ms), 10 Minuten mit Fehlern und Einstürzen: alle Sequenzen enden, nichts bleibt hängen", () => {
    const r = playBot({ seed: 5, policy: "human", sigmaMs: 40, immortal: true, maxT: 600 });
    expect(r.allFinite).toBe(true);
    expect(r.misses + r.collapses).toBeGreaterThan(0);
    expect(r.s.pieces.length).toBeLessThanOrEqual(12);
    expect(r.maxPieces).toBeLessThanOrEqual(13);
    expect(r.s.t).toBeGreaterThanOrEqual(600);
  }, 60_000);
});
