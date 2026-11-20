// Zentrales Sound-System: Web Audio, synthetische Effekte, optionale MP3-Overrides.
// Dateien: src/assets/sounds/<name>.mp3.asset.json (CDN). Fehlt eine Datei, gilt der Synth-Ton bzw. Stille.
import { getMutePreference, setMutePreference } from "./storage";

type Pointer = { url: string };
const POINTERS = import.meta.glob<Pointer>("../assets/sounds/*.asset.json", { eager: true, import: "default" });
/** Hochgeladene Dateien (CDN), Schlüssel = Dateiname ohne .mp3, z. B. "music_tauchgang", "amb_farbenlager", "breath". */
const FILES: Record<string, string> = Object.fromEntries(
  Object.entries(POINTERS).map(([p, v]) => [p.split("/").pop()!.replace(".mp3.asset.json", ""), v.url]),
);
/** Effekt → Datei (überschreibt den Synth-Ton). */
const SFX_FILES: Partial<Record<string, string>> = { start: "whale", breath: "breath" };
/** Lautstärke-Angleich pro Datei (gemessene Lautheit unterschiedlich). */
const TRIM: Record<string, number> = {
  music_tauchgang: 1.1, music_farbenlager: 1.6, music_geschenkturm: 0.95, music_bescherung: 0.8,
  amb_tauchgang: 0.23, amb_farbenlager: 0.55, amb_geschenkturm: 0.16, amb_bescherung: 0.02,
  whale: 0.55, breath: 0.6,
};
export const fileUrl = (key: string) => FILES[key];

const SFX_VOLUME = 0.6;
export const MUSIC_VOLUME = 0.05;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let duck: GainNode | null = null;
let sfxAnalyser: AnalyserNode | null = null;
let musicAnalyser: AnalyserNode | null = null;
let muted = false;
let mutedLoaded = false;
/** Spielpause: Audio bleibt angehalten, bis das Spiel weitergeht (siehe holdAudio). */
let held = false;
/** Zählt Pausen: per sfxAfter/sfxWhenReady verzögerte Effekte von vor einer Pause verfallen. */
let pauseEpoch = 0;
/**
 * Effekt-Bus (→ master) der laufenden Spielphase. Beim Pausieren wird er getrennt und neu angelegt: bereits auf der
 * Audio-Zeitachse geplante Töne (Verzögerungen, lange Rauschflächen) verstummen, statt nach dem Fortsetzen weiterzuspielen.
 * Musik und Ambience laufen nicht über diesen Bus.
 */
let sfxBus: GainNode | null = null;
function sfxOut(): GainNode | null {
  if (!ctx || !master) return null;
  if (!sfxBus) {
    sfxBus = ctx.createGain();
    sfxBus.connect(master);
  }
  return sfxBus;
}

function loadMuted() {
  if (mutedLoaded || typeof window === "undefined") return;
  mutedLoaded = true;
  muted = getMutePreference();
}

export function isMuted() {
  loadMuted();
  return muted;
}

export function setMuted(m: boolean) {
  loadMuted();
  muted = m;
  setMutePreference(m);
  if (ctx && master && musicGain) {
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(m ? 0 : SFX_VOLUME, t, 0.02);
    musicGain.gain.setTargetAtTime(m ? 0 : MUSIC_VOLUME, t, 0.02);
  }
}

/** Beim ersten Tipp aufrufen (iOS). */
export function unlockAudio() {
  if (typeof window === "undefined") return;
  loadMuted();
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : SFX_VOLUME;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = muted ? 0 : MUSIC_VOLUME;
      duck = ctx.createGain();
      musicGain.connect(duck);
      // Pegel-Messung (Tests/Debug): Effekte und Musik getrennt.
      sfxAnalyser = ctx.createAnalyser();
      musicAnalyser = ctx.createAnalyser();
      master.disconnect();
      master.connect(sfxAnalyser).connect(ctx.destination);
      duck.connect(musicAnalyser).connect(ctx.destination);
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>)["__audio"] = { ctx, sfxAnalyser, musicAnalyser, musicGain, duck };
    }
    if (held) return; // pausiert: erst beim Weiterspielen wieder starten
    if (wantPlay) void playMusicIfReady();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    /* kein Audio verfügbar */
  }
}

// ---------- Synth-Bausteine ----------
const vary = () => 1 + (Math.random() * 0.1 - 0.05);

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; delay?: number | undefined; to?: number } = {}) {
  const out = sfxOut();
  if (!ctx || !out) return;
  const t = ctx.currentTime + (opts.delay ?? 0);
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, t);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  const v = opts.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function bell(freq: number, opts: { vol?: number; delay?: number; dur?: number } = {}) {
  const d = opts.dur ?? 0.6;
  tone(freq, d, { vol: (opts.vol ?? 0.25), delay: opts.delay });
  tone(freq * 2.76, d * 0.5, { vol: (opts.vol ?? 0.25) * 0.3, delay: opts.delay });
  tone(freq * 5.4, d * 0.25, { vol: (opts.vol ?? 0.25) * 0.12, delay: opts.delay });
}

let noiseBuf: AudioBuffer | null = null;
function noise(dur: number, opts: { vol?: number; f0?: number; f1?: number; delay?: number; q?: number; attack?: number } = {}) {
  const out = sfxOut();
  if (!ctx || !out) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + (opts.delay ?? 0);
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = opts.q ?? 1.2;
  f.frequency.setValueAtTime(opts.f0 ?? 800, t);
  if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + dur);
  const g = ctx.createGain();
  const v = opts.vol ?? 0.25;
  const a = opts.attack ?? 0.01;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t);
  s.stop(t + dur + 0.02);
}

// ---------- Sound-Map ----------
const SYNTH = {
  // Gemeinsam
  start: (k: number) => { tone(523 * k, 0.12, { type: "triangle" }); tone(784 * k, 0.2, { type: "triangle", delay: 0.1 }); },
  point: (k: number) => tone(1320 * k, 0.08, { type: "triangle", vol: 0.15 }),
  heartLost: (k: number) => { tone(440 * k, 0.15, { type: "triangle" }); tone(330 * k, 0.25, { type: "triangle", delay: 0.12 }); },
  heartGain: (k: number) => { bell(784 * k); bell(1046 * k, { delay: 0.1 }); bell(1318 * k, { delay: 0.2 }); },
  levelUp: (k: number) => tone(600 * k, 0.25, { type: "square", vol: 0.08, to: 1200 * k }),
  gameOver: (k: number) => {
    [784, 659, 523, 392].forEach((f, i) =>
      tone(f * k, 0.22, { type: "triangle", vol: 0.22, delay: i * 0.14 }),
    );
  },
  tierReached: (k: number) => {
    [1046, 1318, 1568, 2093].forEach((f, i) => bell(f * k, { delay: i * 0.09, vol: 0.18 }));
  },
  redeem: (k: number) => {
    noise(0.03, { f0: 3000, vol: 0.2 });
    bell(1568 * k, { delay: 0.05 });
  },
  // Tauchgang (Tonhöhe k steigt bei Sammel-Serien in Dur, siehe tauchgang.fx.ts)
  collect: (k: number) => {
    bell(1046 * k, { vol: 0.15, dur: 0.45 });
    bell(1568 * k, { vol: 0.08, delay: 0.05, dur: 0.35 });
    tone(2093 * k, 0.1, { type: "triangle", vol: 0.025, delay: 0.03 });
  },
  breath: () => noise(0.5, { f0: 400, f1: 2400, vol: 0.18, attack: 0.08 }),
  /** Spritzer beim Auftauchen (zusätzlich zum Atem). */
  surface: () => noise(0.35, { f0: 2600, f1: 700, vol: 0.07, q: 0.7, attack: 0.015 }),
  /** Keine Luft mehr: kurzes Blubbern statt Aufprall. */
  bubbles: (k: number) => {
    [0, 1, 2].forEach((i) =>
      tone((480 + i * 170) * k, 0.07, { vol: 0.06, delay: i * 0.06, to: (860 + i * 190) * k }),
    );
  },
  hit: (k: number) => {
    tone(140 * k, 0.28, { vol: 0.32, to: 55 });
    tone(90 * k, 0.18, { type: "triangle", vol: 0.12, delay: 0.03, to: 60 });
    noise(0.14, { f0: 260, vol: 0.16 });
  },
  /** Knapp ausgewichen: kurzes Wasser-Wusch. */
  nearMiss: () => noise(0.22, { f0: 1800, f1: 500, vol: 0.07, q: 0.8, attack: 0.02 }),
  /** In eine Luftlücke geschwommen (nur bei knapper Luft): heller, leiser Doppelton. */
  airZone: (k: number) => {
    tone(1175 * k, 0.12, { vol: 0.06 });
    tone(1568 * k, 0.16, { vol: 0.05, delay: 0.08 });
  },
  /** Gutschein-Stufe im Spiel erreicht: kurzes Glockenspiel. */
  milestone: (k: number) => {
    [1046, 1318, 1568].forEach((f, i) => bell(f * k, { delay: i * 0.08, vol: 0.14, dur: 0.45 }));
  },
  /** Luft knapp: weiches Zwei-Ton-Signal statt schrillem Rechteck-Piepsen. */
  airLow: (k: number) => {
    tone(880 * k, 0.09, { vol: 0.07 });
    tone(660 * k, 0.12, { vol: 0.06, delay: 0.1 });
  },
  // Farbenlager
  swipe: () => noise(0.12, { f0: 600, f1: 2500, vol: 0.12 }),
  correct: (k: number) => { tone(300 * k, 0.07, { vol: 0.3, to: 600 }); bell(1318 * k, { delay: 0.05, vol: 0.15, dur: 0.35 }); },
  wrong: (k: number) => tone(110 * k, 0.3, { type: "sawtooth", vol: 0.12 }),
  passOk: (k: number) => tone(880 * k, 0.15, { vol: 0.1 }),
  colorWarn: (k: number) => {
    tone(988 * k, 0.08, { type: "square", vol: 0.06 });
    tone(988 * k, 0.08, { type: "square", vol: 0.06, delay: 0.13 });
  },
  combo: (k: number) => {
    [660, 880, 1100].forEach((f, i) =>
      tone(f * k, 0.1, { type: "triangle", vol: 0.14, delay: i * 0.06 }),
    );
  },
  /** Farbwechsel ausgeführt: Kisten rutschen (kurzes Schaben). */
  boxSwap: () => noise(0.25, { f0: 500, f1: 1400, vol: 0.08, q: 0.7, attack: 0.03 }),
  /** Serie gerissen (ab ×2): kurzer fallender Ton zusätzlich zum Fehlerton. */
  streakBreak: (k: number) => tone(330 * k, 0.18, { type: "triangle", vol: 0.1, to: 220 * k }),
  /** Höchsttempo erreicht: kurze Fanfare. */
  maxSpeed: (k: number) => {
    [523, 659, 784].forEach((f, i) =>
      tone(f * k, 0.12, { type: "square", vol: 0.05, delay: i * 0.07 }),
    );
  },
  // Geschenkturm
  drop: () => noise(0.15, { f0: 1800, f1: 500, vol: 0.1 }),
  land: (k: number) => { tone(180 * k, 0.08, { type: "triangle", vol: 0.35, to: 90 }); noise(0.05, { f0: 900, vol: 0.15 }); },
  perfect: (k: number) => { bell(1760 * k, { vol: 0.2, dur: 0.4 }); bell(2637 * k, { delay: 0.08, vol: 0.1, dur: 0.3 }); },
  wobble: (k: number) => tone(140 * k, 0.3, { type: "sawtooth", vol: 0.05, to: 110 * k }),
  splash: () => noise(0.8, { f0: 1500, f1: 300, vol: 0.3, q: 0.6 }),
  delivery: (k: number) => { [523, 659, 784, 1046].forEach((f, i) => bell(f * k, { delay: i * 0.1, vol: 0.18 })); },
  gust: () => noise(1.4, { f0: 400, f1: 900, vol: 0.12, q: 0.5, attack: 0.6 }),
  // Bescherung
  throw: () => noise(0.18, { f0: 800, f1: 2800, vol: 0.12 }),
  chimney: (k: number) => { tone(260 * k, 0.07, { vol: 0.3, to: 520 }); bell(1318 * k, { delay: 0.05, vol: 0.18 }); },
  bullseye: (k: number) => { SYNTH.chimney(k); bell(1976 * k, { delay: 0.18, vol: 0.16 }); },
  gold: (k: number) => { [1568, 2093, 2637, 3136].forEach((f, i) => bell(f * k, { delay: i * 0.07, vol: 0.13, dur: 0.4 })); },
  bounce: (k: number) => tone(160 * k, 0.12, { type: "triangle", vol: 0.3, to: 90 }),
  missed: (k: number) => tone(196 * k, 0.4, { type: "triangle", vol: 0.18, to: 147 * k }),
  gull: (k: number) => { tone(1400 * k, 0.12, { type: "sawtooth", vol: 0.06, to: 900 }); tone(1300 * k, 0.15, { type: "sawtooth", vol: 0.05, to: 800, delay: 0.14 }); },
  wind: () => noise(1.5, { f0: 300, f1: 700, vol: 0.1, q: 0.5, attack: 0.7 }),
} satisfies Record<string, (k: number) => void>;

export type SfxName = keyof typeof SYNTH;

// Datei-Overrides (nur wenn vorhanden)
const fileCache = new Map<string, AudioBuffer | null | Promise<AudioBuffer | null>>();
function loadFile(url: string): Promise<AudioBuffer | null> {
  if (!ctx) return Promise.resolve(null);
  const c = fileCache.get(url);
  if (c instanceof Promise) return c;
  if (c !== undefined) return Promise.resolve(c);
  const p = fetch(url)
    .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("audio") ? r.arrayBuffer() : null))
    .then((b) => (b && ctx ? ctx.decodeAudioData(b) : null))
    .catch(() => null)
    .then((buf) => { fileCache.set(url, buf); return buf; });
  fileCache.set(url, p);
  return p;
}

const lastPlayed = new Map<string, number>();
/** pitch: optionaler Tonhöhen-Faktor (1 = unverändert), z. B. für aufsteigende Sammel-Serien. */
export function sfx(name: SfxName, pitch = 1) {
  if (!ctx || !master || muted || held) return; // pausiert: Effekte entfallen (nicht nachholen)
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? 0) < 40) return; // Spam-Schutz
  lastPlayed.set(name, now);
  if (duck) { // Ducking: Musik kurz auf 50 %
    const t = ctx.currentTime;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(0.5, t, 0.02);
    duck.gain.setTargetAtTime(1, t + 0.3, 0.08);
  }
  const k = vary() * pitch;
  const key = SFX_FILES[name];
  const url = key ? FILES[key] : undefined;
  if (url) {
    const cached = fileCache.get(url);
    if (cached && !(cached instanceof Promise)) {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = TRIM[key!] ?? 1;
      src.buffer = cached;
      src.playbackRate.value = k;
      src.connect(g).connect(sfxOut() ?? master);
      src.start();
      return;
    }
    if (cached === undefined) void loadFile(url);
  }
  SYNTH[name](k);
}

// ---------- Loops (Ambience) ----------
type Loop = { stop: () => void };
let ambience: Loop | null = null;
export function startAmbience(game: string) {
  stopAmbience();
  const key = `amb_${game}`;
  const url = FILES[key];
  if (!ctx || !master || !url) return;
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(master);
  let src: AudioBufferSourceNode | null = null;
  let stopped = false;
  void loadFile(url).then((buf) => {
    if (!buf || !ctx || stopped) return;
    src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(g);
    src.start();
    g.gain.setTargetAtTime(TRIM[key] ?? 0.4, ctx.currentTime, 0.6);
  });
  ambience = {
    stop: () => {
      stopped = true;
      if (ctx) g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => { try { src?.stop(); } catch { /* ignore */ } g.disconnect(); }, 600);
    },
  };
}
/** Effekt-Dateien vorladen (beim Start-Tipp). */
/** Effekt abspielen, sobald die Datei geladen ist (max. 1.5 s warten, sonst Synth). */
export function sfxWhenReady(name: SfxName) {
  const key = SFX_FILES[name];
  const url = key ? FILES[key] : undefined;
  if (!url || !ctx) return sfx(name);
  const epoch = pauseEpoch; // dazwischen pausiert → verfällt
  const t = setTimeout(() => {
    if (epoch === pauseEpoch) sfx(name);
  }, 1500);
  void loadFile(url).then(() => {
    clearTimeout(t);
    if (epoch === pauseEpoch) sfx(name);
  });
}
/** Effekt nach ms abspielen (statt setTimeout + sfx); verfällt, wenn das Spiel dazwischen pausiert wurde. */
export function sfxAfter(name: SfxName, ms: number) {
  const epoch = pauseEpoch;
  setTimeout(() => {
    if (epoch === pauseEpoch) sfx(name);
  }, ms);
}
export function preloadSfx() {
  for (const k of Object.values(SFX_FILES)) if (k && FILES[k]) void loadFile(FILES[k]);
}
export function stopAmbience() {
  ambience?.stop();
  ambience = null;
}

// ---------- Musik ----------
// Nur Web Audio (AudioBuffer -> trim -> musicGain -> duck), nie ein Audio-Element am Lautsprecher.
let musicId: string | null = null;
let musicSrc: { src: AudioBufferSourceNode; trim: GainNode } | null = null;
let wantPlay = false;
let musicToken = 0;

export function prepareMusic(id: string) {
  if (typeof window === "undefined") return;
  if (musicId === id) return;
  stopMusic(0);
  musicId = id;
  const url = FILES[`music_${id}`];
  if (url && ctx) void loadFile(url);
}

async function playMusicIfReady() {
  if (!ctx || !musicGain || !musicId || musicSrc || !wantPlay || held) return;
  const key = `music_${musicId}`;
  const url = FILES[key];
  if (!url) return; // keine Datei -> stumm
  const token = ++musicToken;
  const buf = await loadFile(url);
  if (!buf || token !== musicToken || !wantPlay || musicSrc || !ctx || !musicGain || held) return;
  if (ctx.state !== "running") { try { await ctx.resume(); } catch { /* */ } }
  if (token !== musicToken || !wantPlay || musicSrc) return;
  const trim = ctx.createGain();
  trim.gain.value = TRIM[key] ?? 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(trim).connect(musicGain);
  musicGain.gain.cancelScheduledValues(ctx.currentTime);
  musicGain.gain.setValueAtTime(0, ctx.currentTime);
  musicGain.gain.setTargetAtTime(muted ? 0 : MUSIC_VOLUME, ctx.currentTime, 0.15);
  src.start();
  musicSrc = { src, trim };
}

export function startMusic() {
  wantPlay = true;
  void playMusicIfReady();
}
export function pauseMusic() {
  if (ctx && ctx.state === "running") void ctx.suspend();
}
export function resumeMusic() {
  if (ctx && ctx.state === "suspended") void ctx.resume();
}
/**
 * Spielpause: hold = true hält das ganze Audio an (auch wenn der Tab wieder sichtbar wird);
 * hold = false setzt es fort und startet die Musik, falls sie noch nicht lief.
 */
export function holdAudio(hold: boolean) {
  if (hold && !held) {
    // Alles, was vor der Pause geplant wurde, verfällt: Timer (Epoche) und Töne auf der Zeitachse (Bus trennen).
    pauseEpoch++;
    sfxBus?.disconnect();
    sfxBus = null;
  }
  held = hold;
  if (hold) pauseMusic();
  else if (typeof document === "undefined" || !document.hidden) {
    resumeMusic();
    if (wantPlay) void playMusicIfReady();
  }
}
export function stopMusic(fadeMs = 600) {
  wantPlay = false;
  musicToken++;
  stopAmbience();
  musicId = null;
  const m = musicSrc;
  musicSrc = null;
  if (!m) return;
  const end = () => { try { m.src.stop(); } catch { /* */ } m.src.disconnect(); m.trim.disconnect(); };
  if (ctx && musicGain && fadeMs > 0) {
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setTargetAtTime(0, ctx.currentTime, fadeMs / 3000);
    setTimeout(end, fadeMs);
  } else end();
}

/** Tab-Wechsel: einmal global registrieren. */
let visBound = false;
export function bindVisibility() {
  if (visBound || typeof document === "undefined") return;
  visBound = true;
  window.addEventListener("keydown", () => unlockAudio());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseMusic();
    else if (!held) resumeMusic();
  });
}
