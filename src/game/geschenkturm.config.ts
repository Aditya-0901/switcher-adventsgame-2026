/** Schwierigkeit Geschenkturm je Lieferung (d = 1, 2, 3 …). Gameplay, Tests und Simulation teilen diese Werte. */

export const packagesFor = (d: number) => (d <= 2 ? 8 : d <= 4 ? 10 : 12);

export const POINTS_PERFECT = 20;
export const POINTS_OK = 5;
/**
 * Perfekt: Landemitte weniger als so viele px von der Auflagemitte entfernt (Turm-Koordinaten).
 * Bis 15.11.2026: 4 px (≈ ±35 ms Zeitfenster); auf Wunsch des Auftraggebers 6 px – validiert per Simulation und Browser.
 */
export const PERFECT_WINDOW = 6;
export const deliveryBonus = (d: number) => 30 * d;

/** Pendel: ab Lieferung 2 je +9 % Tempo. */
export const omegaFor = (d: number) => ((2 * Math.PI) / 2.8) * Math.pow(1.09, d - 1);

/** Auslenkung: Basis (aus Flossenbreite) +5 px je Lieferung, max. ±110. */
export const swingRangeFor = (d: number, base: number) => Math.min(110, base + (d - 1) * 5);

/** Wellengang: je Lieferung +20 %. */
export const waveFactor = (d: number) => Math.pow(1.2, d - 1);

/** Laufkatze: Aufhängung fährt ab Lieferung 3 seitlich (±25, ab 5 ±40 px, Periode 5 s). */
export const trolleyOffset = (d: number, t: number) =>
  d < 3 ? 0 : (d < 5 ? 25 : 40) * Math.sin((2 * Math.PI * t) / 5);

/** Windböen ab Lieferung 4 (schwächer). */
export const gustsActive = (d: number) => d >= 4;
export const GUST_DURATION = 1.5;
export const nextGustIn = (rnd = Math.random) => 4 + rnd() * 4;
/** Seitliche Böen-Verschiebung des hängenden Pakets in px (Spitze). */
export const gustPush = (d: number) => 14 + (d - 4) * 4;

/** Turmneigung (rad) durch Höhe und Wellengang; ab ~8 Paketen deutlich. */
export const heightWobble = (n: number, d: number) => Math.pow(Math.max(0, n - 4), 1.5) * 0.0028 * waveFactor(d);
