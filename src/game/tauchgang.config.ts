/**
 * Tauchgang – Spielregeln, Schwierigkeitskurve, Luftlücken, faire Spawns und Tag/Nacht-Takt.
 * Einzige Quelle für Spiel (spiel.tauchgang.tsx / tauchgang.core.ts), Tests und Simulation (src/sim).
 * Punkte (+10 pro Produkt), Produkte und Gutschein-Schwellen (games.ts) bleiben unverändert.
 */

// ---------- Welt (Referenz 390 × 844; kleinere Bildschirme zeigen sie verkleinert, siehe viewport.ts) ----------
export const W = 390;
export const SURF = 236;
export const FLOOR = 784;
export const WX = 110;
export const WW = 120;
export const WH = 73;
export const REST_Y = 420;
/** Rechteck-Treffer für Sammelbares: 75 % der Box (wie bisher). */
export const PICKUP_HIT = 0.75;
export const PRODUCT_W = 64;
export const PRODUCT_POINTS = 10;
/** Eisscholle: logische Höhe 64 × 1.2, Oberkante 24 px über der Oberfläche (wie bisher). */
export const FLOE_H = 64 * 1.2;
export const FLOE_TOP = SURF - 24;

// ---------- Wal ----------
export const WHALE = {
  rise: 720,
  sink: 420,
  maxUp: 250,
  maxDown: 260,
  minY: SURF + WH / 2 - 16,
  maxY: FLOOR - WH / 2 + 6,
} as const;
/** Nach einem Treffer: so lange keine weiteren Schäden (und dasselbe Hindernis trifft ohnehin nur einmal). */
export const INVULN_S = 1.5;
/** Unter diesem Luftstand gilt Auftauchen als Atemzug (Fontäne, Klang). */
export const BREATH_BELOW = 0.95;

// ---------- Schwierigkeit: eine stetige Kurve statt Stufen alle 15 s ----------
export const DIFFICULTY = {
  /** Start- und Höchsttempo (px/s). Früher 120 → 280 in Stufen; 280 liess in der Vorschau ≈ 1 s Reaktionszeit. */
  startSpeed: 120,
  maxSpeed: 230,
  /** Dauer der weichen S-Kurve bis zum Höchsttempo (s). Danach bleibt alles konstant – spielbar ohne Ende. */
  rampSeconds: 120,
  /** Volle Luft reicht anfangs 14 s, am Ende 9.5 s (früher bis 9 s ab ≈ 2 min). */
  airStart: 14,
  airEnd: 9.5,
  /** Erste Sekunden ohne Felsen; Haie anfangs langsam und selten. */
  rockFreeSeconds: 8,
  sharkEarlySeconds: 25,
  /** «Schneller!»-Meldung alle 30 s, solange das Tempo steigt. */
  levelSeconds: 30,
} as const;

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

/** Schwierigkeit 0…1 aus der Spielzeit (nicht aus Frames): beginnt und endet sanft, nie sprunghaft. */
export const difficulty = (t: number) => smoothstep(t / DIFFICULTY.rampSeconds);
export const scrollSpeed = (t: number) =>
  lerp(DIFFICULTY.startSpeed, DIFFICULTY.maxSpeed, difficulty(t));
/** Sekunden, die volle Luft reicht. */
export const airSeconds = (t: number) =>
  lerp(DIFFICULTY.airStart, DIFFICULTY.airEnd, difficulty(t));
/** Tempo-Stufe für die «Schneller!»-Meldung (endet, wenn das Höchsttempo erreicht ist). */
export const speedLevel = (t: number) =>
  Math.min(
    Math.floor(t / DIFFICULTY.levelSeconds),
    Math.floor(DIFFICULTY.rampSeconds / DIFFICULTY.levelSeconds),
  );

// ---------- Luftlücken: Breite folgt dem Tempo, damit die Zeit zum Auftauchen fair bleibt ----------
export const GAPS = {
  /** Platz, den der Wal (120 px) samt Rand braucht. */
  clearance: 150,
  /**
   * Zusätzliche Zeit (s) über der Lücke: anfangs grosszügig, am Ende knapper – nie unmöglich.
   * Abnahme 15.11.: Lücken ≈ 10–12 % schmaler als zuvor (1.6 / 1.1 s), weiterhin ≥ 0.95 s unter jeder Lücke.
   */
  windowStart: 1.25,
  windowEnd: 0.92,
  /** Streuung der Breite (Faktor 0.9 … 1.15). */
  spreadMin: 0.9,
  spreadMax: 1.15,
  /** Eisschollen: Breite wächst mit der Schwierigkeit … */
  floeMinStart: 170,
  floeMinEnd: 240,
  floeSpread: 110,
  floeSpreadEnd: 160,
  /** … aber zwischen zwei Lücken vergeht höchstens dieser Anteil der vollen Luft. */
  maxPeriodShare: 0.42,
  /** Nicht schmaler als die Original-Eisscholle (140 px Grafik). */
  floeMin: 150,
} as const;

/** Lückenbreite (px) für Zufallswert r ∈ [0, 1). */
export function gapWidth(t: number, r: number) {
  const window = lerp(GAPS.windowStart, GAPS.windowEnd, difficulty(t));
  return GAPS.clearance + scrollSpeed(t) * window * lerp(GAPS.spreadMin, GAPS.spreadMax, r);
}
/** Breite der nächsten Eisscholle (px) nach einer Lücke `gap`; begrenzt, damit die nächste Lücke rechtzeitig kommt. */
export function floeWidth(t: number, r: number, gap: number) {
  const d = difficulty(t);
  const want =
    lerp(GAPS.floeMinStart, GAPS.floeMinEnd, d) + r * lerp(GAPS.floeSpread, GAPS.floeSpreadEnd, d);
  const maxPeriod = airSeconds(t) * GAPS.maxPeriodShare * scrollSpeed(t);
  // Auf 8 px gerundet: endlich viele Breiten, damit Masken- und Bild-Caches in langen Runden nicht wachsen.
  return Math.round(Math.max(GAPS.floeMin, Math.min(want, maxPeriod - gap)) / 8) * 8;
}

// ---------- Hindernisse, Produkte, Herzen ----------
export const SPAWN = {
  /** Felsen: Abstand (px) wird mit der Schwierigkeit kürzer, Grösse wächst – beides begrenzt. */
  rockGapMin: 280,
  rockGapSpread: 240,
  rockDensityMax: 1.2,
  rockScaleMin: 0.8,
  rockScaleSpread: 0.3,
  rockScaleGrowth: 0.25,
  /** Kein Felsen höher als dies (früher wuchsen sie unbegrenzt und versperrten nach Minuten das Meer). */
  rockMaxH: 300,
  /** Produkte: Abstand in px (wie bisher). */
  productGapMin: 170,
  productGapSpread: 150,
  /** Haie: Abstand in s und Eigentempo (px/s nach links), begrenzt. */
  sharkEarlyMin: 7,
  sharkEarlySpread: 3,
  sharkMin: 4,
  sharkSpread: 3,
  sharkDensityMax: 1.4,
  sharkEarlySpeed: 25,
  sharkEarlySpeedSpread: 20,
  sharkSpeed: 50,
  sharkSpeedSpread: 30,
  sharkSpeedGrowth: 50,
  /** So lange (s) kündigt sich ein Hai am rechten Rand an, bevor er sichtbar wird. */
  sharkWarnSeconds: 0.7,
  /** Herzen (nur wenn nicht voll), wie bisher. */
  heartMin: 18,
  heartSpread: 10,
  /** Freier senkrechter Korridor, den jeder neue Hai mindestens übrig lässt (≈ 2 Walhöhen). */
  corridor: 2.1 * WH,
} as const;

export const rockGap = (t: number, r: number) =>
  (SPAWN.rockGapMin + r * SPAWN.rockGapSpread) / (1 + SPAWN.rockDensityMax * difficulty(t));
/** Auf 0.02 abgerundet (nie über rockMaxH): endlich viele Felsgrössen, damit der Kollisionsmasken-Cache in langen Runden nicht wächst. */
export const rockScale = (t: number, r: number, assetH: number) =>
  Math.floor(
    Math.min(
      SPAWN.rockScaleMin + r * (SPAWN.rockScaleSpread + SPAWN.rockScaleGrowth * difficulty(t)),
      SPAWN.rockMaxH / assetH,
    ) * 50,
  ) / 50;
export const productGap = (r: number) => SPAWN.productGapMin + r * SPAWN.productGapSpread;
export const isEarly = (t: number) => t < DIFFICULTY.sharkEarlySeconds;
export const sharkInterval = (t: number, r: number) =>
  isEarly(t)
    ? SPAWN.sharkEarlyMin + r * SPAWN.sharkEarlySpread
    : (SPAWN.sharkMin + r * SPAWN.sharkSpread) / (1 + SPAWN.sharkDensityMax * difficulty(t));
/** Eigentempo eines Hais (px/s, positiv = nach links). */
export const sharkSpeed = (t: number, r: number) =>
  isEarly(t)
    ? SPAWN.sharkEarlySpeed + r * SPAWN.sharkEarlySpeedSpread
    : SPAWN.sharkSpeed + r * (SPAWN.sharkSpeedSpread + SPAWN.sharkSpeedGrowth * difficulty(t));
/** Startabstand rechts vom Rand, damit die Ankündigung `sharkWarnSeconds` dauert. */
export const sharkLead = (t: number, ownSpeed: number) =>
  (scrollSpeed(t) + ownSpeed) * SPAWN.sharkWarnSeconds;
export const heartInterval = (r: number) => SPAWN.heartMin + r * SPAWN.heartSpread;

// ---------- Tag/Nacht ----------
export const DAY_NIGHT = {
  /** Dauer eines vollen Zyklus Tag → Abend → Nacht → Morgen (s Spielzeit). */
  cycleSeconds: 120,
  /** Startpunkt im Zyklus (0 = Vormittag, Sonne steigt). */
  startPhase: 0,
} as const;

// ---------- Meilensteine im Spiel (gleiche Schwellen wie die Gutscheine) ----------
export const MILESTONE_TEXT = (pct: number) => `${pct} %-Stufe erreicht!`;

// ---------- Regelsatz (austauschbar für Simulationen, z. B. Vergleich mit den bisherigen Kurven) ----------
export const RULES = {
  scrollSpeed,
  airSeconds,
  speedLevel,
  gapWidth,
  floeWidth,
  rockGap,
  rockScale,
  productGap,
  sharkInterval,
  sharkSpeed,
  sharkLead,
  heartInterval,
  rockFreeSeconds: DIFFICULTY.rockFreeSeconds as number,
};
export type Rules = typeof RULES;
