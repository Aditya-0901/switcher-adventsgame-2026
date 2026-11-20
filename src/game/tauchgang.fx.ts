/**
 * Tauchgang – reine Darstellung: Farbwelt, Licht, Partikel, Wal-Animation, Sammel-/Treffer-Effekte.
 * Nichts hier verändert Spielmechanik, Kollision, Punkte oder den Spiel-Zufall: Effekte nutzen einen eigenen
 * Zufallsgenerator (decoRandom), damit z. B. reduzierte Bewegung (weniger Partikel) den Spielablauf nie verschiebt.
 */
import { decoRandom } from "@/game/assets";

/** Canvas-Farbwelt: kräftiges Türkis an der Oberfläche → tiefes Ozeanblau (spiegelt die --ocean-*-Tokens in styles.css). */
export const OCEAN = {
  surface: "#1f97bd",
  upper: "#167fab",
  mid: "#0f5b8d",
  deep: "#0b3a6c",
  abyss: "#08224b",
  haze: "#0d4f80",
  light: "#c8f6ff",
  caustic: "#a6f1ff",
  spark: "#fff3a0",
  yellow: "#ffed00",
  heart: "#ff5577",
  hit: "#ff2d4a",
  ice: "#e9f8ff",
  debris: "#2b3b45",
  shadow: "#021022",
} as const;

// ---------- Spielnahe Helfer (Darstellung und Kollision teilen sie) ----------

/** Wal-Neigung aus der Steiggeschwindigkeit – dieselbe Funktion für Kollisions-Pose und Zeichnung. */
export const whaleAngle = (vy: number) => Math.max(-0.35, Math.min(0.35, vy / 700));

export type AirLevel = "ok" | "mid" | "low";
/** Unter 25 % warnt auch der Ton (wie bisher), unter 50 % wird die Anzeige gelb. */
export const AIR_LOW = 0.25;
export const AIR_MID = 0.5;
export const airLevel = (air: number): AirLevel =>
  air < AIR_LOW ? "low" : air < AIR_MID ? "mid" : "ok";
/** Abstand der Luft-Warntöne: ruhiger als früher (fest 0.7 s), erst kurz vor Schluss dichter. */
export const airBeepInterval = (air: number) => (air < 0.12 ? 0.75 : 1.1);

/** Sammel-Serie (nur Klang/Partikel, Punkte bleiben immer +10): Treffer innerhalb von 2.5 s Spielzeit steigen in Dur auf. */
export const STREAK_WINDOW = 2.5;
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
export const nextStreak = (streak: number, lastT: number, t: number) =>
  t - lastT <= STREAK_WINDOW ? streak + 1 : 1;
export const streakPitch = (streak: number) =>
  2 ** (MAJOR[Math.min(Math.max(streak, 1), MAJOR.length) - 1]! / 12);

/** Herz-Flug ins HUD: das neue Herz erscheint erst, wenn das fliegende Herz ankommt (Verluste sofort). */
export const HEART_FLIGHT_MS = 650;
export const shownLives = (real: number, shown: number, now: number, landAt: number) =>
  real <= shown || now >= landAt ? real : shown;

/** Lage des Punkte-Chips im HUD (Bühnen-px): px-4 + halbe Chipbreite; 16 Polster + 40 Logo-Zeile + 12 Abstand + halbe Chiphöhe. */
export const scoreTarget = (safeTop: number) => ({ x: 58, y: safeTop + 84 });

// ---------- Auswertung: Zähler und Gutschein-Strecke laufen synchron (gleiche Verzögerung, Dauer und Kurve) ----------
export const COUNT_DELAY = 350;
export const COUNT_MS = 1200;
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
/** Zeitpunkt (ms), an dem die Füllung eine Stufe erreicht – dann leuchtet ihr Meilenstein auf. */
export const tierTime = (at: number, score: number, max: number) => {
  const end = Math.min(score, max);
  if (end <= 0) return COUNT_DELAY;
  return Math.round(COUNT_DELAY + COUNT_MS * (1 - Math.cbrt(1 - Math.min(1, at / end))));
};

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Offscreen-Sprites (einmal erzeugt, danach nur drawImage) ----------

type Canvas = HTMLCanvasElement;
function makeCanvas(w: number, h: number): [Canvas, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const g = c.getContext("2d");
  return g ? [c, g] : null;
}

const glowCache = new Map<string, Canvas>();
/** Weicher, runder Lichtpunkt in einer Farbe (für additive Funken, Glanz, Herz-Schein). */
export function glowSprite(color: string): Canvas | null {
  const hit = glowCache.get(color);
  if (hit) return hit;
  const m = makeCanvas(64, 64);
  if (!m) return null;
  const [c, g] = m;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "#ffffff");
  r.addColorStop(0.18, color);
  r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  glowCache.set(color, c);
  return c;
}

let ray: Canvas | null = null;
/** Lichtstrahl: oben hell, nach unten und zu den Seiten weich auslaufend. */
export function raySprite(): Canvas | null {
  if (ray) return ray;
  const m = makeCanvas(64, 256);
  if (!m) return null;
  const [c, g] = m;
  const across = g.createLinearGradient(0, 0, 64, 0);
  across.addColorStop(0, "rgba(255,255,255,0)");
  across.addColorStop(0.5, "rgba(255,255,255,1)");
  across.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = across;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = "destination-in";
  const down = g.createLinearGradient(0, 0, 0, 256);
  down.addColorStop(0, "rgba(0,0,0,1)");
  down.addColorStop(0.55, "rgba(0,0,0,0.45)");
  down.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = down;
  g.fillRect(0, 0, 64, 256);
  ray = c;
  return c;
}

const tintCache = new Map<string, Canvas>();
/** Eingefärbte Kopie eines Bildes (Form bleibt, Farbe ersetzt): Wal-Trefferblitz, Schatten-Silhouetten. */
export function tinted(
  img: CanvasImageSource & { naturalWidth?: number },
  key: string,
  w: number,
  h: number,
  color: string,
): Canvas | null {
  const k = `${key}|${w}|${h}|${color}`;
  const hit = tintCache.get(k);
  if (hit) return hit;
  const m = makeCanvas(w * 2, h * 2);
  if (!m) return null;
  const [c, g] = m;
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  tintCache.set(k, c);
  return c;
}

/**
 * Wasserfarbe über dem Hintergrundbild (Bühnen-px, einmal pro Bühnengrösse): Türkis → Ozeanblau → Tiefe,
 * dazu ein kühles Glühen am Himmel. Das Originalbild bleibt darunter sichtbar.
 */
export function gradeCanvas(W: number, H: number, surfY: number): Canvas | null {
  const m = makeCanvas(W, H);
  if (!m) return null;
  const [c, g] = m;
  const sky = g.createRadialGradient(W * 0.82, 0, 0, W * 0.82, 0, surfY * 1.1);
  sky.addColorStop(0, "rgba(255,250,225,0.55)");
  sky.addColorStop(1, "rgba(255,250,225,0)");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, surfY);
  const sea = g.createLinearGradient(0, surfY, 0, H);
  sea.addColorStop(0, OCEAN.surface);
  sea.addColorStop(0.18, OCEAN.upper);
  sea.addColorStop(0.45, OCEAN.mid);
  sea.addColorStop(0.75, OCEAN.deep);
  sea.addColorStop(1, OCEAN.abyss);
  g.globalAlpha = 0.72;
  g.fillStyle = sea;
  g.fillRect(0, surfY, W, H - surfY);
  // Horizontales Licht: Mitte etwas heller als die Ränder (Tiefe statt flacher Fläche).
  const side = g.createLinearGradient(0, 0, W, 0);
  side.addColorStop(0, "rgba(2,16,34,0.28)");
  side.addColorStop(0.45, "rgba(2,16,34,0)");
  side.addColorStop(1, "rgba(2,16,34,0.18)");
  g.globalAlpha = 1;
  g.fillStyle = side;
  g.fillRect(0, surfY, W, H - surfY);
  return c;
}

/** Farbiger Rand über die ganze Bühne (Treffer): Mitte bleibt klar, nur die Ränder glühen. */
export function edgeGlowCanvas(
  W: number,
  H: number,
  color: string,
  strength: number,
): Canvas | null {
  const m = makeCanvas(W, H);
  if (!m) return null;
  const [c, g] = m;
  const r = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.62);
  r.addColorStop(0, `rgba(${color},0)`);
  r.addColorStop(1, `rgba(${color},${strength})`);
  g.fillStyle = r;
  g.fillRect(0, 0, W, H);
  return c;
}

/** Abdunkelung der Ränder unter Wasser (Fokus auf das Spielfeld, Vorder-/Hintergrund-Trennung). */
export function vignetteCanvas(
  W: number,
  H: number,
  surfY: number,
  color = "2,16,34",
  strength = 0.5,
): Canvas | null {
  const m = makeCanvas(W, H);
  if (!m) return null;
  const [c, g] = m;
  const cy = surfY + (H - surfY) * 0.45;
  const r = g.createRadialGradient(
    W * 0.42,
    cy,
    Math.min(W, H) * 0.25,
    W * 0.42,
    cy,
    Math.max(W, H - surfY) * 0.8,
  );
  r.addColorStop(0, `rgba(${color},0)`);
  r.addColorStop(1, `rgba(${color},${strength})`);
  g.fillStyle = r;
  g.fillRect(0, surfY, W, H - surfY);
  const bottom = g.createLinearGradient(0, H - 140, 0, H);
  bottom.addColorStop(0, `rgba(${color},0)`);
  bottom.addColorStop(1, `rgba(${color},${strength * 0.7})`);
  g.fillStyle = bottom;
  g.fillRect(0, H - 140, W, 140);
  return c;
}

// ---------- Partikel ----------

export type ParticleKind = "spark" | "glint" | "ring" | "bubble" | "debris" | "drop";
export type Particle = {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  grav: number;
  drag: number;
};
export type Emit = {
  n: number;
  speed?: [number, number];
  size?: [number, number];
  life?: [number, number];
  color?: string;
  grav?: number;
  drag?: number;
  /** Richtung (rad) und Streuung; ohne Angabe rundum. */
  dir?: number;
  spread?: number;
  /** Startversatz rund um den Punkt. */
  jitter?: number;
};

const ADDITIVE: Record<ParticleKind, boolean> = {
  spark: true,
  glint: true,
  ring: true,
  bubble: false,
  debris: false,
  drop: false,
};

/** Fester Partikel-Pool (keine Allokation pro Frame), eigener Zufall, Obergrenze gegen Lastspitzen. */
export class Particles {
  readonly live: Particle[] = [];
  private free: Particle[] = [];
  private rnd = decoRandom(0x5eed1e);
  /** Faktor für die Anzahl (reduzierte Bewegung: weniger Partikel). */
  density = 1;
  constructor(readonly cap = 180) {}

  emit(kind: ParticleKind, x: number, y: number, o: Emit) {
    const r = this.rnd;
    const n = Math.max(1, Math.round(o.n * this.density));
    for (let i = 0; i < n && this.live.length < this.cap; i++) {
      const a = o.dir === undefined ? r(0, Math.PI * 2) : o.dir + r(-1, 1) * (o.spread ?? 0.5);
      const v = r(...(o.speed ?? [40, 120]));
      const j = o.jitter ?? 0;
      const p = this.free.pop() ?? ({} as Particle);
      p.kind = kind;
      p.x = x + r(-j, j);
      p.y = y + r(-j, j);
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
      p.max = p.life = r(...(o.life ?? [0.4, 0.8]));
      p.size = r(...(o.size ?? [2, 4]));
      p.color = o.color ?? OCEAN.spark;
      p.grav = o.grav ?? 0;
      p.drag = o.drag ?? 1.5;
      this.live.push(p);
    }
  }

  update(dt: number) {
    const l = this.live;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        l[i] = l[l.length - 1]!;
        l.pop();
        this.free.push(p);
        continue;
      }
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /** Alle Partikel verschieben (z. B. mit der Strömung, wenn die Welt scrollt). */
  drift(dx: number) {
    for (const p of this.live) p.x += dx;
  }

  clear() {
    this.free.push(...this.live);
    this.live.length = 0;
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.live.length) return;
    ctx.save();
    for (const additive of [false, true]) {
      ctx.globalCompositeOperation = additive ? "lighter" : "source-over";
      for (const p of this.live) {
        if (ADDITIVE[p.kind] !== additive) continue;
        const t = p.life / p.max; // 1 → 0
        drawParticle(ctx, p, t);
      }
    }
    ctx.restore();
  }
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle, t: number) {
  switch (p.kind) {
    case "spark": {
      const g = glowSprite(p.color);
      const s = p.size * (0.6 + 0.6 * t);
      ctx.globalAlpha = Math.min(1, t * 1.6);
      if (g) ctx.drawImage(g, p.x - s * 2, p.y - s * 2, s * 4, s * 4);
      break;
    }
    case "glint":
      ctx.globalAlpha = Math.sin(t * Math.PI);
      drawGlint(ctx, p.x, p.y, p.size * (0.5 + Math.sin(t * Math.PI)), p.color);
      break;
    case "ring":
      ctx.globalAlpha = t * 0.9;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1 + 3 * t;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.15 - t), 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "bubble":
      ctx.globalAlpha = Math.min(1, t * 2) * 0.8;
      ctx.strokeStyle = OCEAN.light;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fillRect(
        p.x - p.size * 0.45,
        p.y - p.size * 0.5,
        Math.max(1, p.size * 0.4),
        Math.max(1, p.size * 0.4),
      );
      break;
    case "debris":
      ctx.globalAlpha = Math.min(1, t * 1.5);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (p.size / 2) * (0.6 + 0.4 * t), 0, Math.PI * 2);
      ctx.fill();
      break;
    case "drop":
      ctx.globalAlpha = Math.min(1, t * 1.5);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(
        p.x,
        p.y,
        p.size * 0.6,
        p.size,
        Math.atan2(p.vy, p.vx) + Math.PI / 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      break;
  }
}

/** Vierzackiger Glanzstern (additiv). */
export function drawGlint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string,
) {
  const g = glowSprite(color);
  if (g) ctx.drawImage(g, x - s * 1.5, y - s * 1.5, s * 3, s * 3);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(x, y - s * 2.2);
  ctx.lineTo(x + s * 0.28, y);
  ctx.lineTo(x, y + s * 2.2);
  ctx.lineTo(x - s * 0.28, y);
  ctx.closePath();
  ctx.moveTo(x - s * 2.2, y);
  ctx.lineTo(x, y + s * 0.28);
  ctx.lineTo(x + s * 2.2, y);
  ctx.lineTo(x, y - s * 0.28);
  ctx.closePath();
  ctx.fill();
}

// ---------- Flieger (gesammeltes Produkt → Punkte-Chip, Bühnen-px) ----------

export type Flyer = {
  img: CanvasImageSource | null;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  t: number;
  dur: number;
};

export class Flyers {
  readonly live: Flyer[] = [];
  add(f: Omit<Flyer, "t">) {
    if (this.live.length < 8) this.live.push({ ...f, t: 0 });
  }
  update(dt: number) {
    for (const f of this.live) f.t += dt;
    for (let i = this.live.length - 1; i >= 0; i--)
      if (this.live[i]!.t >= this.live[i]!.dur) this.live.splice(i, 1);
  }
  clear() {
    this.live.length = 0;
  }
  draw(ctx: CanvasRenderingContext2D) {
    for (const f of this.live) {
      const p = f.t / f.dur;
      const e = p * p; // beschleunigt ins Ziel («eingesaugt»)
      const x = f.x0 + (f.x1 - f.x0) * e;
      const arc = Math.sin(p * Math.PI) * 60;
      const y = f.y0 + (f.y1 - f.y0) * e - arc;
      const s = 1 - 0.7 * p;
      ctx.save();
      ctx.globalAlpha = 1 - p * 0.5;
      const g = glowSprite(OCEAN.yellow);
      ctx.globalCompositeOperation = "lighter";
      if (g) ctx.drawImage(g, x - 30 * s, y - 30 * s, 60 * s, 60 * s);
      ctx.globalCompositeOperation = "source-over";
      if (f.img) ctx.drawImage(f.img, x - (f.w * s) / 2, y - (f.h * s) / 2, f.w * s, f.h * s);
      ctx.restore();
    }
  }
}

// ---------- Bildschirm-Erschütterung (nur Darstellung) ----------

export class Shake {
  private t = 0;
  private dur = 0;
  private amp = 0;
  private time = 0;
  private strength() {
    return this.t > 0 ? this.amp * (this.t / this.dur) ** 2 : 0;
  }
  /** Stärkere Erschütterung ersetzt eine abklingende, schwächere nie eine laufende stärkere. */
  hit(amp: number, dur = 0.35) {
    if (amp >= this.strength()) {
      this.amp = amp;
      this.dur = dur;
      this.t = dur;
    }
  }
  update(dt: number) {
    this.time += dt;
    this.t = Math.max(0, this.t - dt);
  }
  offset(): { x: number; y: number } {
    const k = this.strength();
    if (k <= 0) return { x: 0, y: 0 };
    return { x: Math.sin(this.time * 71) * k, y: Math.cos(this.time * 53) * k * 0.7 };
  }
}
