import { describe, expect, it } from "vitest";
import { BOX, FL_PRODUCTS, bandSpeed, spawnGap } from "@/game/farbenlager.config";
import {
  BESCHERUNG_TOP, DROP_EXTRA, DROP_GRAVITY, SAFE_MARGIN, TAUCHGANG_TOP, TOAST_POP, TOAST_RISE, bandToScreen, bescherungLayout, dropTime, farbenlagerLayout,
  geschenkturmLayout, placeBox, rotatedBox, safeRect, stageDims, tauchgangLayout, toScreen, toWorld,
} from "@/game/viewport";

// Logische Bühnen (390 breit) echter Handys: [Höhe, Safe Area oben, unten].
// 360×560, 375×548, 390×664, 430×746 mit Browserleisten; 360×640, 390×844, 430×932; Notch/Home-Indikator.
const PHONES: [number, number, number][] = [
  [607, 0, 0], [570, 0, 0], [664, 0, 0], [677, 0, 0], [693, 0, 0], [844, 0, 0], [845, 0, 0],
  [845, 43, 31], [844, 47, 34], [1000, 0, 0],
];

describe("Desktop (844): alle Spiele exakt wie gestaltet", () => {
  it("Tauchgang und Bescherung: Welt 1:1, nicht verschoben", () => {
    for (const v of [tauchgangLayout(stageDims("tauchgang", 844)), bescherungLayout(stageDims("bescherung", 844))]) {
      expect(v).toEqual({ k: 1, ox: 0, oy: 0, left: -0, bottom: 844 });
    }
  });
  it("Farbenlager: Band 150–650, Kisten unverändert", () => {
    const l = farbenlagerLayout(stageDims("farbenlager", 844));
    expect(l.band).toEqual({ x: 121, y: 150, w: 148, h: 500 });
    expect(l.box).toEqual(BOX);
    expect(l.shelfBottom).toBe(400);
    expect([l.k, l.itemScale]).toEqual([1, 1]);
  });
  it("Geschenkturm: keine Verschiebung, Aufhängung 170, Seil ≥ 100, Luft ≥ 140, Schwerkraft 2000", () => {
    const l = geschenkturmLayout(stageDims("geschenkturm", 844));
    expect({ ...l, gravity: undefined }).toEqual({ shift: 0, anchorY: 170, minRope: 100, minGap: 140, gravity: undefined });
    expect(l.gravity).toBeCloseTo(2000, 9);
  });
});

describe("Handy: oben unter dem HUD, unten über der Safe Area verankert", () => {
  for (const [H, st, sb] of PHONES) {
    const tag = `${H} (oben ${st}, unten ${sb})`;
    it(`Tauchgang ${tag}: ganze Welt (Eisbären bis Grund) sichtbar, Vorschau nach rechts wie auf 844`, () => {
      const d = stageDims("tauchgang", H, st, sb);
      const v = tauchgangLayout(d);
      expect(v.k).toBeLessThanOrEqual(1);
      expect(toScreen(v, 0, TAUCHGANG_TOP).y).toBeGreaterThanOrEqual(d.hudBottom);
      expect(toScreen(v, 0, 844).y).toBeCloseTo(H - sb, 6);
      expect(toScreen(v, 390, 0).x).toBeCloseTo(390, 6); // Spawns rechts ausserhalb, gleich weit vor dem Wal
      expect(toWorld(v, ...Object.values(toScreen(v, 123, 456)) as [number, number]).y).toBeCloseTo(456, 6);
    });
    it(`Farbenlager ${tag}: Band unter dem HUD, Kisten vollständig über der Unterkante`, () => {
      const d = stageDims("farbenlager", H, st, sb);
      const l = farbenlagerLayout(d);
      expect(l.band.y).toBeGreaterThanOrEqual(d.hudBottom);
      expect(l.box.down.y + l.box.down.h).toBeLessThanOrEqual(H - sb - 16 + 1e-9);
      expect(l.box.down.y).toBeCloseTo(l.band.y + l.band.h + 4, 5);
      expect(l.box.left.y).toBeGreaterThan(l.band.y + 60);
      expect(l.band.h).toBeGreaterThanOrEqual(240);
    });
    it(`Geschenkturm ${tag}: Aufhängung unter dem HUD, Wal unten sichtbar`, () => {
      const d = stageDims("geschenkturm", H, st, sb);
      const l = geschenkturmLayout(d);
      expect(l.anchorY).toBeGreaterThanOrEqual(d.hudBottom + 30);
      expect(786 + l.shift).toBeLessThanOrEqual(H - sb);
      expect(l.minRope).toBeGreaterThanOrEqual(55);
      expect(l.minGap).toBeGreaterThanOrEqual(85);
    });
    it(`Bescherung ${tag}: Möwen bis Wal sichtbar, Häuser erscheinen rechts wie auf 844`, () => {
      const d = stageDims("bescherung", H, st, sb);
      const v = bescherungLayout(d);
      expect(toScreen(v, 0, BESCHERUNG_TOP).y).toBeGreaterThanOrEqual(d.hudBottom);
      expect(toScreen(v, 0, 780).y).toBeLessThanOrEqual(H - sb + 1e-9);
      expect(toScreen(v, 390, 0).x).toBeCloseTo(390, 6);
      expect(toScreen(v, 8, 0).x).toBeGreaterThanOrEqual(0); // Wal ganz im Bild
    });
  }
});

describe("Fairness: gleiche Zeiten auf jeder Bildschirmhöhe (Referenz 390×844)", () => {
  const ref = { fl: farbenlagerLayout(stageDims("farbenlager", 844)) };
  for (const [H, st, sb] of PHONES) {
    const tag = `${H} (oben ${st}, unten ${sb})`;
    it(`Farbenlager ${tag}: Teil ist gleich lange auf dem Band (500 / Bandtempo)`, () => {
      const l = farbenlagerLayout(stageDims("farbenlager", H, st, sb));
      for (const t of [0, 30, 90]) {
        const screenSpeed = bandSpeed(t) * l.k; // sichtbares Tempo in px/s
        expect(l.band.h / screenSpeed).toBeCloseTo(ref.fl.band.h / bandSpeed(t), 9);
      }
      expect(bandToScreen(l, 150)).toBe(l.band.y);
      expect(bandToScreen(l, 650)).toBeCloseTo(l.band.y + l.band.h, 9);
    });
    it(`Farbenlager ${tag}: Teile überlappen auch beim kleinsten Abstand nicht`, () => {
      const l = farbenlagerLayout(stageDims("farbenlager", H, st, sb));
      const hs = FL_PRODUCTS.map((p) => (72 * p.asset.h) / p.asset.w);
      const hMax = Math.max(...hs);
      const minGap = spawnGap(1000, () => 0); // engster Abstand (Spätphase), Referenz-px
      // Mitte-Mitte-Abstand auf dem Bildschirm minus halbe gezeichnete Höhen beider Teile
      expect((hMax + minGap) * l.k - hMax * l.itemScale).toBeGreaterThanOrEqual(0);
    });
    it(`Geschenkturm ${tag}: Fallzeit des Pakets wie auf 844`, () => {
      const l = geschenkturmLayout(stageDims("geschenkturm", H, st, sb));
      expect(dropTime(l.minGap + DROP_EXTRA, l.gravity)).toBeCloseTo(dropTime(140 + DROP_EXTRA, DROP_GRAVITY), 9);
    });
  }
});

describe("Meldungen vollständig sichtbar", () => {
  const inside = (cx: number, top: number, w: number, h: number, vh: number, hud: number, sb = 0, opt = { rise: TOAST_RISE, pop: TOAST_POP }) => {
    const safe = safeRect(vh, hud, SAFE_MARGIN, sb);
    const p = placeBox(cx, top, w, h, safe, opt);
    const sw = w * p.scale * opt.pop, sh = h * p.scale * opt.pop;
    const cy = p.top + (h * p.scale) / 2;
    expect(p.cx - sw / 2).toBeGreaterThanOrEqual(SAFE_MARGIN - 0.01);
    expect(p.cx + sw / 2).toBeLessThanOrEqual(390 - SAFE_MARGIN + 0.01);
    expect(cy - sh / 2 - opt.rise).toBeGreaterThanOrEqual(hud + SAFE_MARGIN - 0.01);
    expect(cy + sh / 2).toBeLessThanOrEqual(vh - sb - SAFE_MARGIN + 0.01);
    return p;
  };

  it("«Schneller!» im Farbenlager (y 120) landet unter dem HUD statt darüber", () => {
    for (const vh of [570, 607, 693, 844]) {
      const p = inside(195, 120, 90, 28, vh, 117);
      expect(p.top).toBeGreaterThanOrEqual(117 + SAFE_MARGIN + TOAST_RISE - 1);
      expect(p.scale).toBe(1);
    }
  });

  it("mit Notch: Meldungen bleiben unter dem verschobenen HUD und über dem Home-Indikator", () => {
    const d = stageDims("farbenlager", 845, 43, 31);
    inside(195, 120, 90, 28, d.H, d.hudBottom, d.safeBottom);
    const p = inside(195, 830, 90, 28, d.H, d.hudBottom, d.safeBottom);
    expect(p.top + 28).toBeLessThanOrEqual(845 - 31 - SAFE_MARGIN);
  });

  it("Meldungen am Rand werden nach innen geschoben, Breite berücksichtigt", () => {
    const p = inside(330, 400, 150, 28, 700, 117);
    expect(p.cx).toBeCloseTo(390 - SAFE_MARGIN - (150 * TOAST_POP) / 2, 5);
    const q = inside(10, 400, 100, 28, 700, 117);
    expect(q.cx).toBeCloseTo(SAFE_MARGIN + (100 * TOAST_POP) / 2, 5);
  });

  it("zu lange Texte werden verkleinert statt abgeschnitten", () => {
    const p = inside(195, 300, 480, 28, 700, 117);
    expect(p.scale).toBeCloseTo((390 - 2 * SAFE_MARGIN) / (480 * TOAST_POP), 5);
  });

  it("gedrehtes Banner: Hülle inkl. Drehung bleibt im Bereich", () => {
    const bb = rotatedBox(186, 44, 5);
    expect(bb.w).toBeGreaterThan(186);
    const safe = safeRect(607, 117);
    const p = placeBox(195, -50, 186, 44, safe, { rotate: 5 });
    expect(p.top + 22 - bb.h / 2).toBeGreaterThanOrEqual(117 + SAFE_MARGIN - 0.01);
  });
});
