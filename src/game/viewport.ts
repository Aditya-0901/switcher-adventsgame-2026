/**
 * Responsives Bühnen-Layout: Die Bühne ist immer 390 logische px breit und so hoch wie der sichtbare
 * Viewport (Desktop 844). Jedes Spiel verankert seine Elemente oben (unter dem HUD) bzw. unten
 * (über der Safe Area); der Spielbereich dazwischen dehnt/staucht sich. Bei 844 ergeben alle
 * Layouts exakt die ursprünglichen Positionen. Reine Funktionen: Spiele, Shell und Tests rechnen identisch.
 */
import { BOX, type Pos } from "@/game/farbenlager.config";

export const STAGE_W = 390;
/** Referenzhöhe (Desktop-Handyrahmen), für die alle Spiele ursprünglich gestaltet wurden. */
export const REF_H = 844;
/** Abstand jeder Meldung zum Rand des sichtbaren Bereichs (logische px). */
export const SAFE_MARGIN = 12;
/** Höhe des HUD je Spiel ohne Safe Area (Logo-Zeile + Punkte/Herzen-Zeile, gemessen). */
export const HUD_H: Record<string, number> = { tauchgang: 102, farbenlager: 117, geschenkturm: 125, bescherung: 117 };
export const HUD_DEFAULT = 126;
/** Meldungen steigen beim Ausblenden bis zu 50 px auf und poppen auf 105 %. */
export const TOAST_RISE = 50;
export const TOAST_POP = 1.05;
/** Längere Texte werden zweizeilig (max. 350 px) statt einzeilig gesetzt. */
export const TOAST_WRAP_CHARS = 40;
export const TOAST_WRAP_WIDTH = 350;

/** Sichtbare Bühne in logischen px: Gesamthöhe, Safe Areas oben/unten, Unterkante des HUD. */
export type StageDims = { H: number; safeTop: number; safeBottom: number; hudBottom: number };

export const stageDims = (game: string | undefined, H: number, safeTop = 0, safeBottom = 0): StageDims => ({
  H, safeTop, safeBottom, hudBottom: safeTop + ((game && HUD_H[game]) || HUD_DEFAULT),
});
export const sameDims = (a: StageDims, b: StageDims) =>
  a.H === b.H && a.safeTop === b.safeTop && a.safeBottom === b.safeBottom && a.hudBottom === b.hudBottom;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
/** Unterkante des nutzbaren Bereichs (über Home-Indikator/Tab-Leiste). */
export const usableBottom = (d: StageDims) => d.H - d.safeBottom;
/** Verschiebung unten verankerter Elemente gegenüber der 844er-Gestaltung. */
export const bottomShift = (d: StageDims) => usableBottom(d) - REF_H;

/**
 * Gleichmässig skalierte Ansicht einer 844er-Spielwelt (Fairness: alle Zeiten wie auf 390×844).
 * Die Spiellogik läuft unverändert in Weltkoordinaten; nur die Darstellung wird mit k ≤ 1 verkleinert,
 * unten am nutzbaren Rand und rechts verankert (Vorschau nach rechts = gleiche Zeit wie auf der Referenz).
 * contentTop: oberste Welt-y, die unter dem HUD sichtbar sein muss.
 */
export type WorldView = { k: number; ox: number; oy: number; left: number; bottom: number };
export function worldView(d: StageDims, contentTop: number): WorldView {
  const ub = usableBottom(d);
  const k = Math.min(1, (ub - d.hudBottom - 6) / (REF_H - contentTop));
  const ox = STAGE_W - STAGE_W * k, oy = ub - REF_H * k;
  return { k, ox, oy, left: -ox / k, bottom: (d.H - oy) / k };
}
export const toScreen = (v: WorldView, x: number, y: number) => ({ x: v.ox + x * v.k, y: v.oy + y * v.k });
export const toWorld = (v: WorldView, x: number, y: number) => ({ x: (x - v.ox) / v.k, y: (y - v.oy) / v.k });

/** Tauchgang: Eisbären (Welt-y 180) bis Meeresgrund (844) sichtbar; Oberfläche 236, Grund 784 in Weltkoordinaten. */
export const TAUCHGANG_TOP = 180;
export const tauchgangLayout = (d: StageDims) => worldView(d, TAUCHGANG_TOP);

export type Rect = { x: number; y: number; w: number; h: number };
/** Farbenlager: Band beginnt unter dem HUD, Kisten unten verankert (Rand 43 → min. 16 px auf kurzen Screens). */
export function farbenlagerLayout(d: StageDims) {
  const top = d.hudBottom - HUD_H["farbenlager"]!;
  const short = Math.max(0, REF_H - (usableBottom(d) - top));
  const margin = clamp(43 - short * 0.1, 16, 43);
  const dy = usableBottom(d) - margin - (BOX.down.y + BOX.down.h);
  const box: Record<Pos, Rect> = {
    left: { ...BOX.left, y: BOX.left.y + dy },
    right: { ...BOX.right, y: BOX.right.y + dy },
    down: { ...BOX.down, y: BOX.down.y + dy },
  };
  const bandY = 150 + top;
  const band: Rect = { x: 121, y: bandY, w: 148, h: Math.max(160, 650 + dy - bandY) };
  /** Unterkante der Regale im Hintergrund: nie hinter den seitlichen Kisten. */
  const shelfBottom = Math.min(400 + top, box.left.y - 40);
  // Fairness: Teile laufen in 500er-Referenzkoordinaten (Zeit auf dem Band wie bei 844);
  // Darstellung um k gestaucht, Teile ab k < 0.83 etwas kleiner, damit sie sich nicht überlappen.
  const k = band.h / 500;
  return { band, box, shelfBottom, k, itemScale: Math.min(1, 1.2 * k) };
}
/** Referenz-y auf dem Band (150…650) → Bühnen-y. */
export const bandToScreen = (l: { band: Rect; k: number }, yRef: number) => l.band.y + (yRef - BAND_REF.y) * l.k;
export const BAND_REF = { y: 150, h: 500 } as const;

/** Geschenkturm: Aufhängung unter dem HUD, Wal/Meer unten; Seil-/Luftreserven schrumpfen auf kurzen Screens. */
export function geschenkturmLayout(d: StageDims) {
  const shift = bottomShift(d);
  const avail = usableBottom(d) - d.hudBottom; // 719 bei 844
  const anchorY = d.hudBottom + clamp(45 - (719 - avail) * 0.06, 30, 45);
  const finY = 665 + shift; // Flossenoberkante (Bildschirm) ohne Kamera
  const k = clamp((finY - anchorY - 96 - 60) / 240, 0, 1);
  const minGap = clamp(140 * k, 85, 140);
  // Fairness: Fallstrecke kürzer → Schwerkraft proportional kleiner, Fallzeit √(2·Strecke/g) bleibt gleich.
  return { shift, anchorY, minRope: clamp(100 * k, 55, 100), minGap, gravity: (DROP_GRAVITY * (minGap + DROP_EXTRA)) / (140 + DROP_EXTRA) };
}
export const DROP_GRAVITY = 2000;
/** Zusätzliche Fallstrecke: transparenter Rand unter dem sichtbaren Paketboden (16 % von 96 px). */
export const DROP_EXTRA = 0.16 * 96;
export const dropTime = (gap: number, gravity: number) => Math.sqrt((2 * gap) / gravity);

/** Bescherung: Möwen (Welt-y 240) bis Wasser sichtbar; Flugbahnen, Häuser und Möwen in Weltkoordinaten wie bei 844. */
export const BESCHERUNG_TOP = 240;
export const bescherungLayout = (d: StageDims) => worldView(d, BESCHERUNG_TOP);

export type SafeRect = { left: number; top: number; right: number; bottom: number };

/** Sichtbarer Bereich für Meldungen: Bühne minus Rand, oben nie unter dem HUD, unten über der Safe Area. */
export const safeRect = (viewH: number, hudBottom: number, margin = SAFE_MARGIN, safeBottom = 0): SafeRect => ({
  left: margin,
  right: STAGE_W - margin,
  top: Math.max(margin, hudBottom + margin),
  bottom: viewH - safeBottom - margin,
});

/** Achsparallele Hülle eines um seine Mitte gedrehten Rechtecks. */
export const rotatedBox = (w: number, h: number, deg: number) => {
  const r = (Math.abs(deg) * Math.PI) / 180;
  return { w: w * Math.cos(r) + h * Math.sin(r), h: w * Math.sin(r) + h * Math.cos(r) };
};

export type BoxOptions = { rise?: number; pop?: number; rotate?: number };

/**
 * Platziert eine Box (gemessen w × h, Wunsch: horizontale Mitte cx, Oberkante top) vollständig im sicheren Bereich,
 * inkl. Aufsteigen (rise), Pop-Skalierung und Drehung. Zu breite Boxen werden verkleinert statt abgeschnitten.
 */
export function placeBox(cx: number, top: number, w: number, h: number, safe: SafeRect, opt: BoxOptions = {}) {
  const rise = opt.rise ?? 0, pop = opt.pop ?? 1;
  const bb = rotatedBox(w, h, opt.rotate ?? 0);
  const scale = Math.min(1, (safe.right - safe.left) / (bb.w * pop), (safe.bottom - safe.top - rise) / (bb.h * pop));
  const halfW = (bb.w * scale * pop) / 2;
  const halfH = (bb.h * scale * pop) / 2;
  const x = clamp(cx, safe.left + halfW, safe.right - halfW);
  const cy = clamp(top + (h * scale) / 2, safe.top + rise + halfH, safe.bottom - halfH);
  return { cx: x, top: cy - (h * scale) / 2, scale };
}
