/**
 * Farbenlager-Kern (farbenlager.core.ts): unveränderte Regeln (Punkte, Serie, Herzen, Durchlassen, Falle),
 * Fairness beim Farbwechsel, Schutz nach dem Spielende, leerer Pool, Ansagen, Höchsttempo und eine lange Sitzung
 * mit einem fehlerfreien Spieler (keine unvermeidbaren Verluste).
 */
import { describe, expect, it, vi } from "vitest";
import * as FL from "@/game/farbenlager.config";
import {
  PW,
  ZONE_Y,
  createState,
  dismissTrap,
  sortItem,
  stepGame,
  type Events,
  type Item,
  type State,
} from "@/game/farbenlager.core";
import { BAND_REF } from "@/game/viewport";

const pool = vi.hoisted(() => ({ empty: false }));
vi.mock("@/game/farbenlager.config", async (orig) => {
  const m = await orig<typeof import("@/game/farbenlager.config")>();
  return {
    ...m,
    productPool: (...a: Parameters<typeof m.productPool>) =>
      pool.empty ? [] : m.productPool(...a),
  };
});

/** Reproduzierbarer Zufall. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const asset = FL.FL_PRODUCTS[0]!.asset;
let ids = 1000;
function put(s: State, color: string, y = ZONE_Y): Item {
  const h = (PW * asset.h) / asset.w;
  const it = { id: ids++, asset, color, h, y: y - h / 2 };
  s.items.push(it);
  return it;
}
/** Zustand mit festen Kisten und ohne baldigen Farbwechsel. */
function fresh(seed = 1) {
  const s = createState(rng(seed));
  s.untilChange = 1e9;
  s.nextSpawn = 1e9;
  return s;
}
function recorder() {
  const log: { type: string; data: unknown }[] = [];
  const ev: Events = {
    reward: (d) => log.push({ type: "reward", data: d }),
    lose: (d) => log.push({ type: "lose", data: d }),
    over: () => log.push({ type: "over", data: null }),
    changeWarn: (d) => log.push({ type: "changeWarn", data: d }),
    changeApply: (d) => log.push({ type: "changeApply", data: d }),
    trapIntro: (d) => log.push({ type: "trapIntro", data: d }),
    notice: (d) => log.push({ type: "notice", data: d }),
  };
  return { log, ev, of: (t: string) => log.filter((l) => l.type === t) };
}
const posOf = (s: State, color: string) => FL.POSES.find((p) => s.assign[p] === color)!;
const noBoxColor = (s: State) =>
  FL.FL_COLORS.map((c) => c.id).find((c) => !FL.hasBox(s.assign, c))!;
const exitY = BAND_REF.y + BAND_REF.h + 5;
/** stepGame begrenzt einen Aufruf auf 0.1 s (Ruckler-Schutz): längere Zeit in Frames fortschreiben. */
function run(s: State, seconds: number, rnd: () => number, ev: Events) {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60)
    stepGame(s, Math.min(1 / 60, seconds - t), rnd, ev);
}

describe("Farbenlager-Kern: Punkte, Serie, Herzen (unverändert)", () => {
  it("richtig einsortiert 10 × Multiplikator, richtig durchgelassen 5 × Multiplikator", () => {
    const s = fresh();
    const r = recorder();
    for (let i = 0; i < 12; i++)
      expect(sortItem(s, put(s, s.assign.left), "left", rng(2), r.ev)).toBe(true);
    // Serie 1–4: ×1, 5–9: ×2, 10–12: ×3 → 4·10 + 5·20 + 3·30
    expect(s.score - 20).toBe(4 * 10 + 5 * 20 + 3 * 30); // −20: Herzen voll beim 10. → +20
    const pass = put(s, noBoxColor(s), exitY);
    stepGame(s, 1 / 120, rng(3), r.ev);
    expect(s.items).not.toContain(pass);
    expect(r.of("reward").at(-1)!.data).toMatchObject({ pos: null, pts: 5 * 3, mult: 3 });
  });

  it("die Serie zählt richtig durchgelassene Teile mit: 10 in Folge = 1 Herz (inkl. Durchläufer)", () => {
    const s = fresh();
    s.lives = 2;
    const r = recorder();
    for (let i = 0; i < 5; i++) sortItem(s, put(s, s.assign.down), "down", rng(4), r.ev);
    for (let i = 0; i < 5; i++) {
      put(s, noBoxColor(s), exitY);
      stepGame(s, 1 / 120, rng(5), r.ev);
    }
    expect(s.streak).toBe(10);
    expect(s.lives).toBe(3);
    const last = r.of("reward").at(-1)!.data as { heart: boolean; bonus: number; pos: unknown };
    expect(last).toMatchObject({ heart: true, bonus: 0, pos: null });
  });

  it("bei vollen Herzen gibt es nach 10 in Folge +20 statt eines Herzens; höchstens 3 Herzen", () => {
    const s = fresh();
    const r = recorder();
    for (let i = 0; i < 10; i++) sortItem(s, put(s, s.assign.right), "right", rng(6), r.ev);
    expect(s.lives).toBe(3);
    expect(r.of("reward").at(-1)!.data).toMatchObject({ heart: true, bonus: 20 });
    expect(s.score).toBe(4 * 10 + 5 * 20 + 30 + 20);
  });

  it("Fehler kosten ein Herz und setzen die Serie zurück; Meldungen wie bisher", () => {
    const s = fresh();
    const r = recorder();
    sortItem(s, put(s, s.assign.left), "left", rng(7), r.ev);
    expect(sortItem(s, put(s, s.assign.left), "right", rng(7), r.ev)).toBe(false);
    expect([s.lives, s.streak]).toEqual([2, 0]);
    expect(r.of("lose")[0]!.data).toMatchObject({ why: "wrong", text: "Falsche Kiste!" });
    sortItem(s, put(s, noBoxColor(s)), "down", rng(7), r.ev);
    expect(r.of("lose")[1]!.data).toMatchObject({ why: "pass", text: "Durchlaufen lassen!" });
    put(s, s.assign.down, exitY);
    stepGame(s, 1 / 120, rng(7), r.ev);
    expect(r.of("lose")[2]!.data).toMatchObject({ why: "missed", text: "Verpasst!", pos: null });
    expect(s.over).toBe(true);
  });

  it("Fallenfehler: Erklärung mit echter Farbe und Schrift", () => {
    const s = fresh();
    s.assign = { left: "petrol", right: "lavender", down: "gris_chine" };
    s.labels = { ...s.assign, left: "gris_chine" };
    s.trapSeen = true;
    const r = recorder();
    expect(sortItem(s, put(s, "gris_chine"), "left", rng(8), r.ev)).toBe(false);
    expect(r.of("lose")[0]!.data).toMatchObject({
      why: "trap",
      text: "Falsch – die Kiste ist Petrol, nicht Gris Chiné",
      trueColor: "petrol",
      labelColor: "gris_chine",
    });
  });
});

describe("Farbenlager-Kern: Spielende, leerer Pool", () => {
  it("zwei Teile verlassen im selben Schritt das Band beim letzten Herz: nur ein Verlust, ein Spielende", () => {
    const s = fresh();
    s.lives = 1;
    const r = recorder();
    put(s, s.assign.left, exitY);
    put(s, s.assign.right, exitY + 4);
    stepGame(s, 1 / 120, rng(9), r.ev);
    expect(r.of("lose")).toHaveLength(1);
    expect(r.of("over")).toHaveLength(1);
    expect(s.lives).toBe(0);
    run(s, 0.5, rng(9), r.ev);
    expect(r.of("lose")).toHaveLength(1);
    expect(sortItem(s, s.items[0]!, "right", rng(9), r.ev)).toBeNull();
    expect(r.of("reward")).toHaveLength(0);
  });

  it("leerer Produkt-Pool: das Band läuft weiter, kein Absturz, später wieder Produkte", () => {
    const s = createState(rng(10));
    pool.empty = true;
    try {
      stepGame(s, 0.05, rng(10));
      expect(s.items).toHaveLength(0);
      expect(s.nextSpawn).toBeGreaterThan(0);
      for (let i = 0; i < 20; i++) stepGame(s, 0.05, rng(10));
      expect(s.items).toHaveLength(0);
      expect(s.t).toBeGreaterThan(1);
    } finally {
      pool.empty = false;
    }
    for (let i = 0; i < 20; i++) stepGame(s, 0.05, rng(10));
    expect(s.items.length).toBeGreaterThan(0);
  });
});

describe("Farbenlager-Kern: fairer Farbwechsel", () => {
  it("Teile in der Sortierzone behalten die alte Zuordnung; die Kisten wechseln erst danach", () => {
    const s = fresh(11);
    s.t = 70; // ab 60 s ohne Vorwarnung: Wechsel wäre sofort
    s.untilChange = 1;
    const r = recorder();
    const old = { ...s.assign };
    const inZone = put(s, old.left, ZONE_Y + 20);
    const above = put(s, old.right, BAND_REF.y + 60);
    sortItem(s, put(s, old.down), "down", rng(11), r.ev); // löst die Ankündigung aus
    expect(s.pending).not.toBeNull();
    expect(s.protect).toEqual([inZone.id]);
    expect(s.protect).not.toContain(above.id);
    run(s, 0.2, rng(11), r.ev);
    expect(s.assign).toEqual(old); // Anzeige = Beurteilung: noch alte Kisten
    expect(r.of("changeApply")).toHaveLength(0);
    expect(sortItem(s, inZone, "left", rng(11), r.ev)).toBe(true); // nach alter (sichtbarer) Zuordnung richtig
    stepGame(s, 1 / 120, rng(11), r.ev);
    expect(r.of("changeApply")).toHaveLength(1);
    expect(s.assign).not.toEqual(old);
  });

  it("mit Vorwarnung: Wechsel erst nach Ablauf der Warnzeit, betroffene Kisten werden angekündigt", () => {
    const s = fresh(12);
    s.untilChange = 1;
    const r = recorder();
    sortItem(s, put(s, s.assign.left), "left", rng(12), r.ev);
    expect(s.warn).toBe(FL.warnDuration(0));
    const affected = r.of("changeWarn")[0]!.data as FL.Pos[];
    expect(affected.length).toBeGreaterThan(0);
    run(s, 0.9, rng(12), r.ev);
    expect(r.of("changeApply")).toHaveLength(0);
    run(s, 0.15, rng(12), r.ev);
    expect(r.of("changeApply")).toHaveLength(1);
    expect(r.of("changeApply")[0]!.data).toEqual(affected);
  });
});

describe("Farbenlager-Kern: Falle", () => {
  it("erste Falle: 1.5 s Lernpause (Band steht, Wischen gesperrt), Tippen beendet sie, nur einmal", () => {
    const s = fresh(13);
    s.score = 1600;
    s.labels = { ...s.assign, left: s.assign.right };
    const r = recorder();
    const it = put(s, s.assign.left, BAND_REF.y + 100);
    stepGame(s, 1 / 120, rng(13), r.ev);
    expect(s.trapPause).toBeCloseTo(FL.TRAP_HINT_SECONDS - 1 / 120, 5);
    expect(r.of("trapIntro")[0]!.data).toEqual(["left"]);
    const y = it.y;
    run(s, 0.5, rng(13), r.ev);
    expect(it.y).toBe(y);
    expect(sortItem(s, it, "left", rng(13), r.ev)).toBeNull();
    expect(dismissTrap(s)).toBe(true);
    expect(dismissTrap(s)).toBe(false);
    stepGame(s, 0.1, rng(13), r.ev);
    expect(it.y).toBeGreaterThan(y);
    s.labels = { ...s.assign, down: s.assign.left };
    stepGame(s, 0.1, rng(13), r.ev);
    expect(r.of("trapIntro")).toHaveLength(1);
  });

  it("Falle nur 1500–2599 Punkte, 40 % je Farbwechsel", () => {
    const a = { left: "petrol", right: "lavender", down: "gris_chine" };
    const lie = (score: number, seed: number) =>
      FL.falseLabelPositions(a, FL.makeLabels(a, score, rng(seed))).length > 0;
    let n = 0;
    for (let i = 0; i < 4000; i++) n += lie(1600, i) ? 1 : 0;
    expect(n / 4000).toBeGreaterThan(0.37);
    expect(n / 4000).toBeLessThan(0.43);
    for (let i = 0; i < 300; i++) {
      expect(lie(1499, i)).toBe(false);
      expect(lie(2600, i)).toBe(false);
    }
  });
});

describe("Farbenlager-Kern: Ansagen und Höchsttempo", () => {
  it("statt «Schneller!» alle 10 s: genau vier sinnvolle Ansagen in fester Reihenfolge", () => {
    const s = fresh(14);
    s.lives = 1e6; // nur Zeitachse prüfen
    const r = recorder();
    const at: Record<string, number> = {};
    r.ev.notice = (n) => (at[n] = s.t);
    for (let i = 0; i < 200 * 20; i++) stepGame(s, 0.05, rng(14), r.ev);
    expect(Object.keys(at)).toEqual(["newColors", "noWarning", "faster", "maxSpeed"]);
    expect(at["newColors"]).toBeCloseTo(FL.LATE_COLOR_T, 1);
    expect(at["noWarning"]).toBeCloseTo(60, 1);
    expect(at["faster"]).toBeCloseTo(90, 1);
    expect(at["maxSpeed"]).toBeCloseTo(130, 1);
  });

  it("Band: alle 10 s +15 % wie bisher, gedeckelt bei 300 px/s", () => {
    expect(FL.bandSpeed(0)).toBe(55);
    expect(FL.bandSpeed(125)).toBeCloseTo(55 * 1.15 ** 12, 6);
    expect(FL.bandSpeed(130)).toBe(300);
    expect(FL.bandSpeed(600)).toBe(300);
    expect(FL.bandSpeed(180, Infinity)).toBeGreaterThan(600); // ohne Deckel wie früher
  });
});

describe("Farbenlager-Kern: lange Sitzung mit fehlerfreiem Spieler", () => {
  /**
   * Spieler mit menschlicher Taktung: höchstens eine Aktion je 0.18 s, greift das unterste Teil mit passender Kiste
   * erst in der Sortierzone und beurteilt immer nach der sichtbaren Kistenfarbe (nicht der Schrift).
   */
  function session(seed: number, seconds: number) {
    const rnd = rng(seed);
    const s = createState(rnd);
    let cool = 0;
    let lost = 0;
    let traps = 0;
    const ev: Events = { lose: () => lost++, trapIntro: () => traps++ };
    const h = 1 / 60;
    while (s.t < seconds && !s.over) {
      if (s.trapPause > 0) dismissTrap(s);
      stepGame(s, h, rnd, ev);
      cool -= h;
      if (cool > 0) continue;
      const it = s.items
        .filter((i) => FL.hasBox(s.assign, i.color) && i.y + i.h / 2 >= ZONE_Y)
        .sort((a, b) => b.y - a.y)[0];
      if (!it) continue;
      sortItem(s, it, posOf(s, it.color), rnd, ev);
      cool = 0.18;
    }
    return { s, lost, traps };
  }

  it("10 Minuten × 12 Sitzungen: kein unvermeidbarer Verlust, Wechsel und Falle kommen vor", () => {
    let traps = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = session(seed, 600);
      expect(r.lost, `Sitzung ${seed} bei t=${r.s.t.toFixed(1)}`).toBe(0);
      expect(r.s.over).toBe(false);
      expect(r.s.changes).toBeGreaterThan(50);
      expect(r.s.items.length).toBeLessThan(20); // keine Ansammlung
      traps += r.traps;
    }
    expect(traps).toBeGreaterThan(0);
  }, 60_000);
});
