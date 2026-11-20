import { describe, expect, it } from "vitest";
import { hasBox, makeLabels, multiplier, nextChangeIn, productPool, shuffleAssign, trapActive, warnDuration, bandSpeed, POSES } from "@/game/farbenlager.config";
import { BOX, TRAP_HINT_SECONDS, boxOpening, falseLabelPositions, isLabelTrapMistake } from "@/game/farbenlager.config";
import { farbenlagerBoxAsset } from "@/game/assets";

describe("Neue Kisten und Fallen", () => {
  it("Etiketten zeigen links nach rechts und rechts/unten nach links", () => {
    expect(farbenlagerBoxAsset("petrol", "gris_chine", "left").src).toBe("/assets/02_Farbenlager/neu/kiste_petrol_gris_chine_rechts.png");
    for (const pos of ["right", "down"] as const) expect(farbenlagerBoxAsset("petrol", "petrol", pos).src).toBe("/assets/02_Farbenlager/neu/kiste_petrol_petrol_links.png");
  });
  it("Öffnung bei 50 % Breite und 15 % Höhe; Kisten bleiben vollständig im Spiel", () => {
    expect([BOX.left.w, BOX.left.h, BOX.right.w, BOX.right.h, BOX.down.w, BOX.down.h]).toEqual([120, 105, 120, 105, 168, 147]);
    for (const pos of POSES) {
      const b = BOX[pos];
      expect(boxOpening(pos)).toEqual({ x: b.x + b.w * 0.5, y: b.y + b.h * 0.15 });
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(390);
      expect(b.y + b.h).toBeLessThanOrEqual(844);
    }
  });
  it("erste Fallenpause dauert 1.5 Sekunden", () => {
    expect(TRAP_HINT_SECONDS).toBe(1.5);
  });
  it("Sortieren zählt echte Farbe, falsche passende Schrift ist ein Fallenfehler", () => {
    const a = { left: "petrol", right: "lavender", down: "gris_chine" };
    const labels = { ...a, left: "gris_chine" };
    expect(falseLabelPositions(a, labels)).toEqual(["left"]);
    expect(isLabelTrapMistake(a, labels, "left", "gris_chine")).toBe(true);
    expect(isLabelTrapMistake(a, labels, "left", "petrol")).toBe(false);
    expect(isLabelTrapMistake(a, labels, "right", "gris_chine")).toBe(false);
  });
});

describe("Farbenlager-Regeln", () => {
  it("Multiplikator ×2 ab 5, ×3 ab 10, ×4 ab 20", () => {
    expect([4, 5, 9, 10, 19, 20].map(multiplier)).toEqual([1, 2, 2, 3, 3, 4]);
  });
  it("Falle nur zwischen 20-%- und 30-%-Schwelle (1500–2599)", () => {
    expect(trapActive(1499)).toBe(false);
    expect(trapActive(1500)).toBe(true);
    expect(trapActive(2599)).toBe(true);
    expect(trapActive(2600)).toBe(false);
  });
  it("ausserhalb des Bereichs nie falsche Schrift", () => {
    const a = { left: "petrol", right: "lavender", down: "gris_chine" };
    for (let i = 0; i < 200; i++) expect(makeLabels(a, 1000)).toEqual(a);
  });
  it("im Bereich trägt hoechstens eine Kiste einen falschen Namen", () => {
    const a = { left: "petrol", right: "lavender", down: "gris_chine" };
    let traps = 0;
    for (let i = 0; i < 500; i++) {
      const l = makeLabels(a, 2000);
      const wrong = POSES.filter((p) => l[p] !== a[p]).length;
      expect(wrong).toBeLessThanOrEqual(1);
      traps += wrong;
    }
    expect(traps).toBeGreaterThan(120);
    expect(traps).toBeLessThan(280);
  });
  it("Farbwechsel mischt immer neu, 3 verschiedene Farben", () => {
    let prev = shuffleAssign(null);
    for (let i = 0; i < 100; i++) {
      const n = shuffleAssign(prev);
      expect(POSES.some((p) => n[p] !== prev[p])).toBe(true);
      expect(new Set(Object.values(n)).size).toBe(3);
      prev = n;
    }
  });
  it("Durchlaeufer: Farbe ohne Kiste", () => {
    expect(hasBox({ left: "petrol", right: "lavender", down: "gris_chine" }, "marine")).toBe(false);
  });
  it("Wechselintervalle und Warnung", () => {
    expect(nextChangeIn(0, 0)).toBe(8);
    for (let i = 0; i < 50; i++) {
      const a = nextChangeIn(1, 5); expect(a).toBeGreaterThanOrEqual(4); expect(a).toBeLessThanOrEqual(7);
      const b = nextChangeIn(5, 70); expect(b).toBeGreaterThanOrEqual(3); expect(b).toBeLessThanOrEqual(5);
    }
    expect([0, 25, 45, 61].map(warnDuration)).toEqual([1, 0.6, 0.3, 0]);
  });
  it("Band alle 10 s +15 %", () => {
    expect(bandSpeed(10) / bandSpeed(0)).toBeCloseTo(1.15);
  });
});

import { activeColors, LATE_COLOR_T } from "@/game/farbenlager.config";
describe("Farbenlager Farben", () => {
  it("auch durchlaufende Produkte: Blanc und Marine erst ab 30 s", () => {
    const a = { left: "petrol", right: "lavender", down: "gris_chine" };
    expect(productPool(a, 29.99, true).some(p => ["blanc", "marine"].includes(p.color))).toBe(false);
    expect(new Set(productPool(a, 30, true).map(p=>p.color))).toEqual(new Set(["blanc", "marine"]));
  });
  it("Start nur Lavender, Gris Chiné, Petrol; Blanc und Marine erst später", () => {
    expect(activeColors(0).map((c) => c.id).sort()).toEqual(["gris_chine", "lavender", "petrol"]);
    expect(activeColors(LATE_COLOR_T).map((c) => c.id)).toContain("marine");
    for (let i = 0; i < 50; i++) {
      const a = shuffleAssign(null, Math.random, 5);
      expect(Object.values(a).some((c) => c === "blanc" || c === "marine")).toBe(false);
    }
  });
});

import { GRAB_MARGIN, nextAbove, pickProduct } from "@/game/farbenlager.config";
describe("Wischen auf das berührte Teil", () => {
  const low = { y: 500, h: 80 }, high = { y: 380, h: 80 };
  const items = [high, low];
  it("Wischstart auf dem oberen Teil greift dieses", () => {
    expect(pickProduct(items, 160, 420, 159, 72)).toBe(high);
  });
  it("Trefferfläche hat 16 px Rand", () => {
    expect(GRAB_MARGIN).toBe(16);
    expect(pickProduct(items, 159 - 16, 420, 159, 72)).toBe(high);
    expect(pickProduct(items, 159 - 17, 420, 159, 72)).toBe(low);
  });
  it("Ohne Treffer gilt das unterste Teil", () => {
    expect(pickProduct(items, 30, 100, 159, 72)).toBe(low);
  });
  it("Pfeil hoch springt auf das nächste Teil darüber", () => {
    expect(nextAbove(items, null)).toBe(high);
    expect(nextAbove(items, high)).toBe(high);
  });
});

import { swipeTarget } from "@/game/farbenlager.config";
describe("Wischrichtung zur Kiste", () => {
  const top = { x: 195, y: 170 }; // Produkt erscheint gerade oben
  const low = { x: 195, y: 600 }; // Produkt weit unten auf dem Band
  const deg = (a: number, len = 80) => [-Math.sin((a * Math.PI) / 180) * len, Math.cos((a * Math.PI) / 180) * len] as const;
  it("Produkt ganz oben, 45° nach unten-links → linke Kiste", () => {
    expect(swipeTarget(top, -60, 60)).toBe("left");
  });
  it("Produkt ganz oben, 45° nach unten-rechts → rechte Kiste", () => {
    expect(swipeTarget(top, 60, 60)).toBe("right");
  });
  it("senkrecht nach unten → Mitte, oben wie unten", () => {
    expect(swipeTarget(top, 0, 80)).toBe("down");
    expect(swipeTarget(low, 0, 80)).toBe("down");
  });
  it("Produkt weit unten, waagrecht → Seite", () => {
    expect(swipeTarget(low, -80, 0)).toBe("left");
    expect(swipeTarget(low, 80, 0)).toBe("right");
  });
  it("leicht schräg ohne deutliches dx bleibt Mitte", () => {
    expect(swipeTarget(top, ...deg(8))).toBe("down");
  });
  it("knapper Fall (unter 10° Unterschied) mit deutlichem dx → Seite", () => {
    expect(swipeTarget({ x: 195, y: 540 }, ...deg(40))).toBe("left");
    expect(swipeTarget({ x: 195, y: 540 }, ...deg(-40))).toBe("right");
  });
  it("nach oben oder zu kurz → keine Kiste (unverändert)", () => {
    expect(swipeTarget(top, 0, -80)).toBeNull();
    expect(swipeTarget(top, -10, 10)).toBeNull();
  });
});
