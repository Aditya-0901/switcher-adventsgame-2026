/**
 * Tauchgang – Tag/Nacht-Zyklus (reine Funktionen, ohne Zeichnen).
 * Ein Zyklus Tag → Goldene Stunde → Sonnenuntergang → Dämmerung → Nacht → Morgen → Tag wird allein aus der
 * Spielzeit berechnet: keine Frames, kein Zustand. Pause friert ihn ein, nach dem Fortsetzen geht er nahtlos weiter.
 * Zwischen den Schlüsselbildern wird mit smoothstep geblendet; die Liste schliesst ringförmig (1 = 0), deshalb
 * gibt es auch am Zyklusende keinen Sprung. Sonne und Mond laufen auf stetigen Bögen hinter dem Horizont.
 */
import { DAY_NIGHT, SURF, W, clamp01, lerp, smoothstep } from "./tauchgang.config";

export type RGB = readonly [number, number, number];
export type Look = {
  skyTop: RGB;
  skyHorizon: RGB;
  /** Wasserfarbe: Oberfläche, oben, Mitte, Tiefe. */
  sea: readonly [RGB, RGB, RGB, RGB];
  /** Deckkraft der Wasserfarbe über dem Original-Hintergrund. */
  seaAlpha: number;
  /** Lichtfarbe und -stärke (Strahlen, Lichtspiel, Glitzern). */
  light: RGB;
  lightK: number;
  /** Dunst über dem fernen Grund. */
  haze: RGB;
  /** Umgebungs-Tönung der Kulisse (nicht der Spielobjekte). */
  ambient: RGB;
  ambientA: number;
  stars: number;
  /** Biolumineszenz (Nacht): leuchtendes Plankton. */
  bio: number;
  vignette: number;
};

const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

type Key = { at: number; name: Phase; look: Look };
export type Phase = "day" | "golden" | "sunset" | "twilight" | "night" | "dawn";

const look = (o: {
  skyTop: string;
  skyHorizon: string;
  sea: [string, string, string, string];
  seaAlpha: number;
  light: string;
  lightK: number;
  haze: string;
  ambient: string;
  ambientA: number;
  stars: number;
  bio: number;
  vignette: number;
}): Look => ({
  ...o,
  skyTop: hex(o.skyTop),
  skyHorizon: hex(o.skyHorizon),
  sea: [hex(o.sea[0]), hex(o.sea[1]), hex(o.sea[2]), hex(o.sea[3])],
  light: hex(o.light),
  haze: hex(o.haze),
  ambient: hex(o.ambient),
});

const DAY = look({
  skyTop: "#7cc3ee",
  skyHorizon: "#eaf7ff",
  sea: ["#22c3d4", "#169fc4", "#0f6da6", "#0b3d78"],
  seaAlpha: 0.7,
  light: "#fff6d6",
  lightK: 1,
  haze: "#0d5a8a",
  ambient: "#ffffff",
  ambientA: 0,
  stars: 0,
  bio: 0,
  vignette: 0.42,
});
/** Schlüsselbilder (Anteil am Zyklus). Die Nacht bleibt hell genug: Spielobjekte werden nie getönt. */
export const KEYS: readonly Key[] = [
  { at: 0, name: "day", look: DAY },
  { at: 0.3, name: "day", look: { ...DAY, light: hex("#fff1c8") } },
  {
    at: 0.4,
    name: "golden",
    look: look({
      skyTop: "#5d9fd6",
      skyHorizon: "#ffc870",
      sea: ["#3fbab2", "#2a95a8", "#176793", "#0e3a72"],
      seaAlpha: 0.7,
      light: "#ffd27a",
      lightK: 0.92,
      haze: "#1a587e",
      ambient: "#ffb347",
      ambientA: 0.09,
      stars: 0,
      bio: 0,
      vignette: 0.46,
    }),
  },
  {
    at: 0.48,
    name: "sunset",
    look: look({
      skyTop: "#4a5f9e",
      skyHorizon: "#ff8c55",
      sea: ["#3a90a3", "#246f93", "#164f80", "#0c2f66"],
      seaAlpha: 0.72,
      light: "#ffa25e",
      lightK: 0.68,
      haze: "#1d4677",
      ambient: "#ff7a3d",
      ambientA: 0.12,
      stars: 0.05,
      bio: 0.05,
      vignette: 0.5,
    }),
  },
  {
    at: 0.56,
    name: "twilight",
    look: look({
      skyTop: "#283166",
      skyHorizon: "#a86a90",
      sea: ["#21628a", "#1a537d", "#13416e", "#0b2a55"],
      seaAlpha: 0.76,
      light: "#c9a8ff",
      lightK: 0.42,
      haze: "#1f3566",
      ambient: "#5a3d8f",
      ambientA: 0.12,
      stars: 0.45,
      bio: 0.45,
      vignette: 0.55,
    }),
  },
  {
    at: 0.64,
    name: "night",
    look: look({
      skyTop: "#0d1840",
      skyHorizon: "#2b4274",
      sea: ["#1b5788", "#144778", "#0f3767", "#0a244f"],
      seaAlpha: 0.8,
      light: "#bfdcff",
      lightK: 0.36,
      haze: "#122c5c",
      ambient: "#12306a",
      ambientA: 0.18,
      stars: 1,
      bio: 1,
      vignette: 0.58,
    }),
  },
  {
    at: 0.86,
    name: "night",
    look: look({
      skyTop: "#0f1c48",
      skyHorizon: "#33497c",
      sea: ["#1d5b8b", "#16497a", "#0f3868", "#0a2550"],
      seaAlpha: 0.8,
      light: "#c4dfff",
      lightK: 0.38,
      haze: "#142e5e",
      ambient: "#12306a",
      ambientA: 0.17,
      stars: 0.9,
      bio: 0.9,
      vignette: 0.57,
    }),
  },
  {
    at: 0.94,
    name: "dawn",
    look: look({
      skyTop: "#5a72ad",
      skyHorizon: "#ffb79c",
      sea: ["#2a8aa6", "#1f7299", "#155585", "#0d3466"],
      seaAlpha: 0.74,
      light: "#ffcfae",
      lightK: 0.66,
      haze: "#24507e",
      ambient: "#ff9a8a",
      ambientA: 0.08,
      stars: 0.15,
      bio: 0.25,
      vignette: 0.48,
    }),
  },
];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
function mixLook(a: Look, b: Look, t: number): Look {
  return {
    skyTop: mix(a.skyTop, b.skyTop, t),
    skyHorizon: mix(a.skyHorizon, b.skyHorizon, t),
    sea: [
      mix(a.sea[0], b.sea[0], t),
      mix(a.sea[1], b.sea[1], t),
      mix(a.sea[2], b.sea[2], t),
      mix(a.sea[3], b.sea[3], t),
    ],
    seaAlpha: lerp(a.seaAlpha, b.seaAlpha, t),
    light: mix(a.light, b.light, t),
    lightK: lerp(a.lightK, b.lightK, t),
    haze: mix(a.haze, b.haze, t),
    ambient: mix(a.ambient, b.ambient, t),
    ambientA: lerp(a.ambientA, b.ambientA, t),
    stars: lerp(a.stars, b.stars, t),
    bio: lerp(a.bio, b.bio, t),
    vignette: lerp(a.vignette, b.vignette, t),
  };
}

const wrap = (f: number) => ((f % 1) + 1) % 1;
/** Anteil am Zyklus (0…1) aus der Spielzeit. */
export const cyclePhase = (
  t: number,
  cycle: number = DAY_NIGHT.cycleSeconds,
  start: number = DAY_NIGHT.startPhase,
) => wrap(start + t / cycle);

/** Segment um f: Schlüsselbild davor, danach (ringförmig) und Fortschritt u ∈ [0, 1). */
function segment(f: number) {
  let i = KEYS.length - 1;
  while (i > 0 && KEYS[i]!.at > f) i--;
  const a = KEYS[i]!;
  const b = KEYS[(i + 1) % KEYS.length]!;
  const end = i + 1 < KEYS.length ? b.at : 1;
  return { a, b, u: (f - a.at) / (end - a.at) };
}

/**
 * Für vorberechnete Bilder: Index der beiden Schlüsselbilder und Mischanteil e (= smoothstep(u)).
 * Ein über das Bild von `i` mit Deckkraft e gelegtes Bild von `j` ergibt exakt die Farben von lookAt(f).
 */
export function blendAt(f: number) {
  const { a, b, u } = segment(wrap(f));
  return { i: KEYS.indexOf(a), j: KEYS.indexOf(b), e: smoothstep(u) };
}

/** Farbwelt zum Zyklus-Anteil f. */
export function lookAt(f: number): Look {
  const { a, b, u } = segment(wrap(f));
  return mixLook(a.look, b.look, smoothstep(u));
}
/** Name der Phase (für Tests, Debug und die Ansage). Wechselt in der Mitte zwischen zwei verschiedenen Schlüsselbildern. */
export function phaseAt(f: number): Phase {
  const { a, b, u } = segment(wrap(f));
  return u < 0.5 || a.name === b.name ? a.name : b.name;
}

// ---------- Sonne und Mond: Bögen über dem Horizont (Welt-Koordinaten) ----------
/** Horizont = Oberkante des fernen Eises; dahinter versinken Sonne und Mond (Clip plus stetiges Ausblenden, bodyAlpha). */
export const HORIZON_Y = SURF - 38;
const ARC_H = 78;
const SUN = { rise: 0.86, set: 0.53 } as const;
const MOON = { rise: 0.55, set: 0.95 } as const;

export type Body = {
  x: number;
  y: number;
  p: number;
  up: boolean;
  elevation: number;
  alpha: number;
};
/** Sichtbarkeit (0…1): stetig aus der Höhe – unter dem Horizont praktisch 0, darüber voll. */
export const bodyAlpha = (y: number) => smoothstep((HORIZON_Y + 24 - y) / 34);
function arc(f: number, rise: number, set: number): Body {
  const span = wrap(set - rise);
  const p = wrap(f - rise) / span; // 0 … 1 über dem Horizont, > 1 darunter
  const up = p <= 1;
  const elevation = up ? Math.sin(Math.PI * p) : 0;
  // Über dem Horizont ein Bogen; darunter sinkt der Körper weiter und kommt erst zum Aufgang wieder hoch:
  // y ist überall stetig (Start- und Endpunkt liegen beide 22 px unter dem Horizont, Sichtbarkeit ≈ 1 %).
  const q = up ? 0 : (p - 1) / (1 / span - 1);
  const y = up
    ? HORIZON_Y + 22 - (ARC_H + 22) * elevation
    : HORIZON_Y + 22 + 40 * Math.sin(Math.PI * q);
  // Waagrecht: über dem Horizont von links nach rechts; darunter weiter nach rechts hinaus und von links wieder herein.
  // Der einzige Wechsel (rechts → links) liegt am tiefsten Punkt, wo die Sichtbarkeit exakt 0 ist.
  const x = up
    ? lerp(26, W - 26, p)
    : q < 0.5
      ? lerp(W - 26, W + 60, q * 2)
      : lerp(-60, 26, (q - 0.5) * 2);
  return { x, y, p, up, elevation, alpha: bodyAlpha(y) };
}
export const sunAt = (f: number) => arc(wrap(f), SUN.rise, SUN.set);
export const moonAt = (f: number) => arc(wrap(f), MOON.rise, MOON.set);

/** Waagrechte Lage der Lichtquelle (Neigung der Strahlen): gewichtet nach Höhe von Sonne und Mond, stetig. */
export function lightSourceX(f: number) {
  const s = sunAt(f),
    m = moonAt(f);
  // w0 = Grundgewicht der Bildmitte: macht die Übergabe Sonne → Mond weich (Strahlen schwenken ≤ ≈ 22 px/s).
  const ws = s.elevation,
    wm = m.elevation * 0.6,
    w0 = 0.3;
  return (ws * s.x + wm * m.x + w0 * (W / 2)) / (ws + wm + w0);
}

/** Alles, was der Renderer pro Frame braucht. */
export function skyState(t: number, cycle: number = DAY_NIGHT.cycleSeconds) {
  const f = cyclePhase(t, cycle);
  return {
    f,
    look: lookAt(f),
    phase: phaseAt(f),
    sun: sunAt(f),
    moon: moonAt(f),
    lightX: lightSourceX(f),
  };
}
export type SkyState = ReturnType<typeof skyState>;

export const rgb = (c: RGB, a = 1) =>
  a >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp01(a).toFixed(3)})`;
