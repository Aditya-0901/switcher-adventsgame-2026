/** Schwierigkeitsphasen der Bescherung (Zeit in s seit Start). */
export const PHASE_STARTS = [0, 15, 60, 75] as const;
export const phaseOf = (t: number) => (t < 15 ? 1 : t < 60 ? 2 : t < 75 ? 3 : 4);

/**
 * Gesamttempo: 16.11.2026 auf Wunsch des Auftraggebers um 6 % erhöht (spürbar flotter, Zielen bleibt fair –
 * geprüft mit dem Bot im echten Spielkern und im Browser). Abstände, Kamine und Wurfphysik bleiben unverändert.
 */
export const SPEED_SCALE = 1.06;
/** Häusertempo px/s: gleichmässig 36 → 52 in 60 s; danach alle 12 s +10 % (jeweils × SPEED_SCALE). */
export function houseSpeed(t: number) {
  if (t < 60) return SPEED_SCALE * (36 + (16 * Math.max(0, t)) / 60);
  return SPEED_SCALE * 52 * Math.pow(1.1, Math.floor((t - 60) / 12));
}

/** Abstand zwischen Häusern (min, max) in px. */
export const houseGap = (t: number): [number, number] => (t < 60 ? [150, 230] : [130, 210]);

/** Erlaubte Hausvarianten (0 = haus_1, 1 = haus_2, 2 = haus_3). */
export const houseVariants = (t: number) => (t < 15 ? [0, 2] : [0, 1, 2]);

/** Zusätzliche Kamin-Toleranz links/rechts in px (direkter Treffer). */
export const chimneyTolerance = (t: number) => Math.max(0, 8 * (1 - Math.max(0, t) / 60));

/** Magnet-Radius horizontal (px) um den Kamin: lenkt fallende Geschenke sanft hinein. */
export const magnetRadius = (t: number) => Math.max(0, 18 - Math.max(0, t) * 0.2);
/** Höhe über der Kaminoberkante, in der der Magnet wirkt. */
export const MAGNET_HEIGHT = 140;

/** Volltreffer: innere 60 % des Kamins, ohne Magnet. */
export const isBullseye = (rel: number, magnet: boolean) => !magnet && rel >= 0.2 && rel <= 0.8;

/** Vergessenes Haus kostet erst ab 20 s ein Herz. */
export const missCostsHeart = (t: number) => t >= 20;

export const MAX_GIFTS_IN_AIR = 3;

export const goldAllowed = (t: number) => t >= 15;
export const windAllowed = (t: number) => t >= 60;
export const gullsAllowed = (t: number) => t >= 75;

/** Windstärke px/s²: ab 60 s schwach, dann stärker. */
export const windStrength = (t: number, rnd = Math.random) => {
  const k = Math.min(1, Math.max(0, (t - 60) / 90));
  return 6 + 20 * k + rnd() * (10 + 35 * k);
};

/** Gestrichelte Flugbahn: das ganze Spiel über vollständig sichtbar (Schwierigkeit kommt über Tempo, Abstände, Wind, Möwen, Magnet). */
export const aimShare = (_t?: number, _throws?: number, _fourthThrowAt?: number) => 1;
export const GULL_FRAMES = [0, 1, 2, 3, 2, 1] as const;
export const gullFrame = (t: number) => GULL_FRAMES[Math.floor(t * 10) % GULL_FRAMES.length] ?? 0;
export const gullBob = (t: number) => 3 * Math.sin((t * 2 * Math.PI) / 0.6);
/** Körper-Hitbox: 60 × 24, exakt mit Grafik und Spiegelung mitgeführt. */
export const gullBody = (x: number, y: number, vx: number, t: number) => ({
  x: x + (vx < 0 ? 38 : 42),
  y: y + 28 + gullBob(t),
  halfW: 30,
  halfH: 12,
});

/** Wurfkraft relativ zu 120 px Wisch: flache Kurve, Ungenauigkeiten wirken weniger. */
export const POWER_EXP = 0.25;

/** Schokoladenfontäne beim Abschuss (rein optisch). */
export const CHOCO = { dark: "#4a2a14", gloss: "#8a5a32", shine: "#f3dcc0" } as const;
export const JET_SECONDS = 0.35;
export const DROP_SECONDS = 0.7;
export const SQUASH_SECONDS = 0.15;
export type ChocoDrop = { vx: number; vy: number; r: number; delay: number };
export type ChocoFountain = {
  dx: number;
  dy: number;
  len: number;
  fan: number;
  drops: ChocoDrop[];
};
/** Fontäne in Wurfrichtung (dx/dy normiert) mit leichter Variation: 10–16 Tropfen, kurzer Strahl. */
export function chocoFountain(vx: number, vy: number, rnd = Math.random): ChocoFountain {
  const n = Math.hypot(vx, vy) || 1;
  const dx = vx / n,
    dy = vy / n;
  const count = 10 + Math.floor(rnd() * 7);
  const spread = 0.35 + rnd() * 0.25;
  const drops = Array.from({ length: count }, () => {
    const a = (rnd() * 2 - 1) * spread;
    const sp = 150 + rnd() * 120;
    const cx = dx * Math.cos(a) - dy * Math.sin(a),
      cy = dx * Math.sin(a) + dy * Math.cos(a);
    return { vx: cx * sp, vy: cy * sp, r: 1.6 + rnd() * 2.4, delay: rnd() * 0.18 };
  });
  return { dx, dy, len: 46 + rnd() * 18, fan: 10 + rnd() * 6, drops };
}
