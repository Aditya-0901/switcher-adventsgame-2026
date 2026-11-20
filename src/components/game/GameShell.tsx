import { Link } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Play, Volume2, VolumeX, X } from "lucide-react";
import { bindVisibility, holdAudio, isMuted, prepareMusic, setMuted, sfx, preloadSfx, sfxWhenReady, startAmbience, startMusic, stopMusic, unlockAudio } from "@/game/sound";
import { setPaused } from "@/game/pause";
import { ASSETS } from "@/game/assets";
import { TIERS, type GameSlug } from "@/game/games";
import { HeartFallback, LogoFallback, Sprite } from "./Sprite";
import { PhoneFrame, VIEW_W, useStage } from "./PhoneFrame";
import {
  SAFE_MARGIN, TOAST_POP, TOAST_RISE, TOAST_WRAP_CHARS, TOAST_WRAP_WIDTH, placeBox, rotatedBox, safeRect, stageDims,
  type BoxOptions, type SafeRect, type StageDims,
} from "@/game/viewport";

/** good = Erfolg/Info (gelb, wie bisher), bad = Fehler (rot, kurzes Schütteln). */
export type ToastTone = "good" | "bad";
/** fly: "heart" = zusätzlich fliegt ein Herz von der Meldung ins Herz-HUD (opt-in, z. B. Tauchgang). */
export type Toast = {
  id: number;
  text: string;
  x: number;
  y: number;
  tone?: ToastTone | undefined;
  fly?: "heart" | undefined;
};

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, x = 195, y = 320, tone?: ToastTone, fly?: "heart") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, x, y, tone, fly }]);
    setTimeout(() => setToasts((t) => t.filter((q) => q.id !== id)), 900);
  }, []);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __push?: typeof push };
    w.__push = push;
    return () => { if (w.__push === push) delete w.__push; };
  }, [push]);
  return { toasts, push };
}

const HEART_SLOTS = [0, 1, 2];

/** Herzen: ein verlorenes Herz schüttelt sich und zerfällt, ein gewonnenes poppt auf (CSS in styles.css). */
export function Hearts({ lives }: { lives: number }) {
  const prev = useRef(lives);
  const [fx, setFx] = useState({ n: 0, from: lives, to: lives });
  useLayoutEffect(() => {
    const from = prev.current;
    if (lives === from) return;
    prev.current = lives;
    setFx((f) => ({ n: f.n + 1, from, to: lives }));
  }, [lives]);
  return (
    <div className="flex gap-1">
      {HEART_SLOTS.map((i) => {
        const full = i < lives;
        const lost = i >= fx.to && i < fx.from;
        const gained = i >= fx.from && i < fx.to;
        return (
          <span
            key={lost || gained ? `${i}-${fx.n}` : i}
            className={`relative inline-flex ${lost ? "heart-lost" : gained ? "heart-gain" : ""}`}
          >
            <Sprite
              asset={full ? ASSETS.common.herzVoll : ASSETS.common.herzLeer}
              fallback={<HeartFallback full={full} />}
            />
            {lost && (
              <span aria-hidden="true" className="heart-shard pointer-events-none absolute inset-0">
                <Sprite asset={ASSETS.common.herzVoll} fallback={<HeartFallback full />} />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

// ---------- Ozean-HUD (nur Tauchgang, theme="ocean"): plastische SVG-Herzen, Zähler mit Stufen-Fortschritt ----------
const HEART_D =
  "M16 28.6c-.6 0-1.2-.2-1.7-.6C7.7 22.6 2 17.6 2 11.1 2 6.7 5.3 3.4 9.5 3.4c2.7 0 5 1.4 6.5 3.6 1.5-2.2 3.8-3.6 6.5-3.6C26.7 3.4 30 6.7 30 11.1c0 6.5-5.7 11.5-12.3 16.9-.5.4-1.1.6-1.7.6Z";
/** Glänzendes Herz (Variante «Glossy candy», siehe _concepts/tauchgang-cinematic/hearts.html): voll oder leer. */
export function OceanHeart({ full, size = 30 }: { full: boolean; size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 32 30"
      width={size}
      height={Math.round((size * 30) / 32)}
      aria-hidden="true"
      className="ocean-heart"
    >
      {full ? (
        <>
          <defs>
            <radialGradient id={`${id}b`} cx="36%" cy="30%" r="78%">
              <stop offset="0" stopColor="#ff8a9a" />
              <stop offset=".42" stopColor="#f3263f" />
              <stop offset="1" stopColor="#a0021d" />
            </radialGradient>
            <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity=".95" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={HEART_D}
            fill={`url(#${id}b)`}
            stroke="#7a0016"
            strokeOpacity=".55"
            strokeWidth="1.1"
          />
          <path
            d="M6.2 9.6c.4-2.6 2.6-4.1 4.8-3.7 1.3.2 1.9 1.1 1.4 1.8-.8 1-2.7 1.3-4 2.7-.9 1-2.3.7-2.2-.8Z"
            fill={`url(#${id}s)`}
          />
          <circle cx="23.4" cy="8.6" r="1.3" fill="#fff" opacity=".7" />
        </>
      ) : (
        <>
          <path
            d={HEART_D}
            fill="rgba(6,26,56,.55)"
            stroke="rgba(190,230,255,.6)"
            strokeWidth="1.4"
          />
          <path
            d="M6.6 10c.4-2.2 2.2-3.5 4-3.2"
            fill="none"
            stroke="rgba(255,255,255,.35)"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}

const SHARDS = [-150, -110, -60, -20, 30, 80];
/**
 * Ozean-Herzen: bei vollen Leben ein ruhiger Herzschlag; Verlust = Riss, zwei Hälften brechen auseinander, Splitter;
 * Gewinn = Pop mit goldenem Schein und Funken. Gleiche Logik wie Hearts (Verlust sofort, Gewinn bei Ankunft).
 */
function OceanHearts({ lives }: { lives: number }) {
  const prev = useRef(lives);
  const [fx, setFx] = useState({ n: 0, from: lives, to: lives });
  useLayoutEffect(() => {
    const from = prev.current;
    if (lives === from) return;
    prev.current = lives;
    setFx((f) => ({ n: f.n + 1, from, to: lives }));
  }, [lives]);
  return (
    <div className={`ocean-hearts flex gap-1 ${lives >= 3 ? "is-full" : ""}`}>
      {HEART_SLOTS.map((i) => {
        const full = i < lives;
        const lost = i >= fx.to && i < fx.from;
        const gained = i >= fx.from && i < fx.to;
        return (
          <span
            key={lost || gained ? `${i}-${fx.n}` : i}
            data-heart={full ? "full" : "empty"}
            className={`oh-slot relative inline-flex ${lost ? "oh-lost" : gained ? "oh-gain" : ""}`}
            style={{ "--i": i } as React.CSSProperties}
          >
            <span className="oh-body inline-flex">
              <OceanHeart full={full} />
            </span>
            {lost && (
              <span aria-hidden="true" className="oh-break pointer-events-none absolute inset-0">
                <span className="oh-half oh-half-l">
                  <OceanHeart full />
                </span>
                <span className="oh-half oh-half-r">
                  <OceanHeart full />
                </span>
                {SHARDS.map((a) => (
                  <span
                    key={a}
                    className="oh-shard"
                    style={{ "--a": `${a}deg` } as React.CSSProperties}
                  />
                ))}
              </span>
            )}
            {gained && (
              <span aria-hidden="true" className="oh-shine pointer-events-none absolute inset-0">
                {[0, 1, 2, 3].map((k) => (
                  <span
                    key={k}
                    className="oh-spark"
                    style={{ "--a": `${k * 90 + 45}deg` } as React.CSSProperties}
                  />
                ))}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

const COUNT_UP_MS = 380;
/**
 * Ozean-Punkte: die Zahl zählt kurz hoch (direkt am DOM, kein React-Render pro Frame), darunter der Fortschritt
 * zur nächsten Gutschein-Stufe. Bei reduzierter Bewegung sofort der Endwert. aria-label nennt immer den echten Stand.
 */
function OceanScore({
  score,
  tiers,
}: {
  score: number;
  tiers: { pct: number; at: number }[] | undefined;
}) {
  const prev = useRef(score);
  const chipRef = useRef<HTMLDivElement>(null);
  const numRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(score);
  useLayoutEffect(() => {
    const chip = chipRef.current;
    if (chip && score > prev.current) {
      // Puls neu starten, ohne das Element neu zu erzeugen (die Zählung schreibt in dasselbe Element).
      chip.classList.remove("score-bump");
      void chip.offsetWidth;
      chip.classList.add("score-bump");
    }
    prev.current = score;
    // In Reacts eigenen Textknoten schreiben (nicht textContent ersetzen), damit spätere Renders ihn weiter finden.
    const setText = (v: number) => {
      const el = numRef.current;
      if (!el) return;
      const n = el.firstChild;
      if (n && n.nodeType === 3) n.nodeValue = String(v);
      else el.textContent = String(v);
    };
    const from = shown.current;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || score <= from) {
      shown.current = score;
      setText(score);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const frame = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / COUNT_UP_MS));
      shown.current = Math.round(from + (score - from) * (1 - (1 - p) ** 3));
      setText(shown.current);
      if (p < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      shown.current = score;
      setText(score);
    };
  }, [score]);
  const next = tiers?.find((t) => score < t.at);
  const prevAt = tiers?.filter((t) => score >= t.at).at(-1)?.at ?? 0;
  const progress = !tiers ? 0 : next ? (score - prevAt) / (next.at - prevAt) : 1;
  return (
    <div
      ref={chipRef}
      data-score
      aria-label={`${score} Punkte`}
      className="hud-chip hud-score relative overflow-hidden px-3 py-1.5 tabular-nums"
    >
      <span ref={numRef} className="hud-score-num" aria-hidden="true">
        {shown.current}
      </span>
      <span className="hud-score-unit" aria-hidden="true">
        Pkt.
      </span>
      {tiers && (
        <span
          className={`hud-tier ${next ? "" : "is-done"}`}
          title={
            next ? `Nächste Stufe: ${next.pct} % ab ${next.at} Punkten` : "Alle Stufen erreicht"
          }
          aria-hidden="true"
        >
          <span
            className="hud-tier-fill"
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress)).toFixed(3)})` }}
          />
        </span>
      )}
    </div>
  );
}

/** Punkteanzeige: kurzer Puls, sobald Punkte dazukommen. rich = grosse Zahl + kleine Einheit (Ozean-HUD). */
function ScoreChip({
  score,
  rich = false,
  tiers,
}: {
  score: number;
  rich?: boolean;
  tiers?: { pct: number; at: number }[] | undefined;
}) {
  const prev = useRef(score);
  const [bump, setBump] = useState(0);
  useLayoutEffect(() => {
    if (score > prev.current) setBump((b) => b + 1);
    prev.current = score;
  }, [score]);
  if (rich) return <OceanScore score={score} tiers={tiers} />;
  return (
    <div
      key={bump}
      className={`hud-chip px-3 py-1.5 text-sm font-extrabold tabular-nums ${bump ? "score-bump" : ""}`}
    >
      {score} Pkt.
    </div>
  );
}

/** Nach dem Zurückkehren so lange kein Fortsetzen: ein noch laufender Tipp soll nicht sofort weiterspielen. */
const RESUME_GUARD_MS = 400;

/**
 * Pausiert ein laufendes Spiel, sobald der Tab verdeckt wird bzw. die App wechselt (Spielstand bleibt eingefroren,
 * Audio angehalten). Weiter geht es nur per Tipp auf die Pause-Karte oder Leertaste/Enter – dieser Tipp bzw.
 * Tastendruck erreicht das Spiel nicht.
 */
function usePause(active: boolean) {
  const [paused, setPausedState] = useState(false);
  const activeRef = useRef(active);
  const pausedRef = useRef(false);
  const visibleAt = useRef(0);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) {
        visibleAt.current = performance.now();
        return;
      }
      if (!activeRef.current || pausedRef.current) return;
      pausedRef.current = true;
      setPaused(true);
      holdAudio(true);
      setPausedState(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (!pausedRef.current) return;
      pausedRef.current = false;
      setPaused(false);
      holdAudio(false);
    };
  }, []);
  const resume = useCallback(() => {
    if (!pausedRef.current || performance.now() - visibleAt.current < RESUME_GUARD_MS) return;
    pausedRef.current = false;
    setPaused(false);
    setPausedState(false);
    holdAudio(false);
    unlockAudio();
  }, []);
  useEffect(() => {
    if (!paused) return;
    // Spiele hören auf window (Bubbling): im Capture abfangen, damit kein Tastendruck ins Spiel geht.
    const key = (e: KeyboardEvent) => {
      if (e.code === "Tab") return; // Fokus-Navigation (Ton, Schliessen) bleibt möglich
      e.stopImmediatePropagation();
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        if (!e.repeat) resume();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [paused, resume]);
  return { paused, resume };
}

function PauseOverlay({ onResume }: { onResume: () => void }) {
  return (
    <button
      type="button"
      data-pause
      onClick={onResume}
      aria-label="Spiel pausiert. Tippe zum Weiterspielen."
      className="pause-overlay absolute inset-0 z-[5] flex items-center justify-center"
    >
      <span className="overlay-card flex flex-col items-center gap-2 rounded-3xl bg-sw-white px-8 py-6 text-sw-black shadow-lg">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sw-yellow">
          <Play className="ml-1 h-7 w-7 fill-current" />
        </span>
        <span className="text-2xl font-black">Pausiert</span>
        <span className="text-sm font-bold opacity-70">Tippe zum Weiterspielen</span>
      </span>
    </button>
  );
}

/** Spielende: abdunkeln und Endstand zeigen, bis das Spiel wie bisher zur Auswertung wechselt. */
function GameOverOverlay({ score }: { score: number }) {
  return (
    <div
      data-game-over
      role="status"
      className="game-over-dim pointer-events-none absolute inset-0 z-[5] flex items-center justify-center"
    >
      <div className="overlay-card flex flex-col items-center gap-1 rounded-3xl bg-sw-white px-8 py-6 text-sw-black shadow-lg">
        <span className="text-2xl font-black">Spiel vorbei</span>
        <span className="rounded-full bg-sw-yellow px-3 py-1 text-sm font-extrabold tabular-nums">
          {score} Pkt.
        </span>
      </div>
    </div>
  );
}

function SoundButton({ ocean = false }: { ocean?: boolean }) {
  const [muted, setM] = useState(false);
  useEffect(() => setM(isMuted()), []);
  return (
    <button
      type="button"
      aria-label={muted ? "Ton einschalten" : "Ton ausschalten"}
      onClick={() => {
        unlockAudio();
        setMuted(!muted);
        setM(!muted);
      }}
      className={`pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full shadow-sm ${ocean ? "hud-btn" : "bg-sw-white text-sw-black"}`}
    >
      {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
    </button>
  );
}

/** Spielhintergrund oben/unten für randloses Mobile (Verlängerung über/unter dem Spielfeld). */
const STAGE_BG: Record<string, [string, string]> = {
  // oben: Himmel/Wand, unten: unterste Bildzeile von Meeresgrund, Lagerboden, Meer bzw. Wasser
  tauchgang: ["#deedf5", "#0a1a20"],
  farbenlager: ["#ced4d1", "#8d958f"],
  geschenkturm: ["#1b2450", "#173a5c"],
  bescherung: ["#0c1628", "#0b1424"],
};

/** Misst eine Box (ohne Transform) und hält sie vollständig im sicheren Bereich. */
function SafeBox({
  cx, top, safe, opt, anchorClass = "", className, style, children, onBottom, ...rest
}: {
  /** Meldet die Unterkante (Bühnen-px) der platzierten Box, z. B. damit Toasts darunter ausweichen. */
  onBottom?: ((bottom: number) => void) | undefined;
  cx: number; top: number; safe: SafeRect; opt?: BoxOptions | undefined; anchorClass?: string; className: string; style?: React.CSSProperties | undefined; children: ReactNode;
  role?: React.AriaRole;
} & Partial<Record<`data-${string}`, string | boolean | undefined>>) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize((p) => (p && p.w === el.offsetWidth && p.h === el.offsetHeight ? p : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const p = size ? placeBox(cx, top, size.w, size.h, safe, opt) : { cx, top, scale: 1 };
  const bottom = size ? p.top + (size.h * p.scale + rotatedBox(size.w, size.h, opt?.rotate ?? 0).h * p.scale * (opt?.pop ?? 1)) / 2 : 0;
  useLayoutEffect(() => { if (size) onBottom?.(bottom); }, [onBottom, bottom, size]);
  return (
    <div
      className={`pointer-events-none absolute ${anchorClass}`}
      style={{ left: p.cx, top: p.top, width: 0, height: 0, transform: p.scale < 1 ? `scale(${p.scale})` : undefined, transformOrigin: "0 0", visibility: size ? undefined : "hidden" }}
    >
      <div ref={ref} className={className} style={{ width: "max-content", ...style }} {...rest}>
        {children}
      </div>
    </div>
  );
}

/** Start-Hinweis an Welt-Position, aber immer vollständig sichtbar und nie unter dem HUD. */
function TopHint({ top, safe, hint, heartHint }: { top: number; safe: SafeRect; hint: string; heartHint?: string | undefined }) {
  return (
    <SafeBox cx={VIEW_W / 2} top={top} safe={safe} anchorClass="z-10" data-hint className="game-hint px-4 py-3 text-center text-sm font-semibold leading-snug" style={{ width: 350, transform: "translateX(-50%)" }}>
      {hint}
      {heartHint && <div className="mt-2 text-xs font-extrabold text-sw-yellow">{heartHint}</div>}
      <div className="mt-1.5 text-xs font-bold opacity-70">Tippe zum Starten</div>
    </SafeBox>
  );
}

/** Länger stehende Meldung eines Spiels (Bühnen-y = Oberkante, ggf. aus dem Layout), z. B. «Farbwechsel!» oder Fallen-Hinweis. */
export type Notice = { id: string; text: string; y: number | ((d: StageDims) => number); variant: "banner" | "box" };
const atY = (y: number | ((d: StageDims) => number), d: StageDims) => (typeof y === "function" ? y(d) : y);

const LEVEL_TOASTS = ["Schneller!", "Wind!", "Möwen!"];

/** Gemeinsame Sounds: Start, Herzen, Game over, Stufen; Musik pro Spiel. */
function useShellSound(game: string | undefined, showHint: boolean, lives: number, toasts: Toast[]) {
  const started = useRef(false);
  const prevLives = useRef(lives);
  const seenToasts = useRef(new Set<number>());
  useEffect(() => {
    if (!game) return;
    bindVisibility();
    prepareMusic(game);
    return () => stopMusic(600);
  }, [game]);
  useEffect(() => {
    if (!game || showHint || started.current) return;
    started.current = true;
    unlockAudio();
    preloadSfx();
    if (game !== "farbenlager") sfxWhenReady("start");
    startMusic();
    startAmbience(game);
  }, [game, showHint]);
  useEffect(() => {
    const p = prevLives.current;
    prevLives.current = lives;
    if (!game || !started.current) return;
    if (lives < p) {
      if (lives <= 0) { sfx("gameOver"); stopMusic(600); }
      else sfx("heartLost");
    } else if (lives > p && game !== "farbenlager" && game !== "geschenkturm" && game !== "bescherung") sfx("heartGain");
  }, [game, lives]);
  useEffect(() => {
    for (const t of toasts) {
      if (seenToasts.current.has(t.id)) continue;
      seenToasts.current.add(t.id);
      if (LEVEL_TOASTS.includes(t.text)) sfx("levelUp");
      if (t.text === "+1 Herz") sfx("heartGain");
    }
  }, [toasts]);
}

type ShellProps = {
  game?: string;
  score: number;
  center?: ReactNode;
  lives: number;
  hint: string;
  showHint: boolean;
  /** Optionale Oberkante der Hinweis-Box (Bühnen-px, ggf. aus dem Layout), sonst unten. */
  hintTop?: number | ((d: StageDims) => number);
  /** Wird mit der aktuellen Bühne (Höhe, Safe Areas, HUD-Unterkante) befüllt; Spiele lesen sie pro Frame. */
  stage?: { current: StageDims };
  heartHint?: string;
  heartProgress?: { count: number; target: number };
  toasts: Toast[];
  /** Länger stehende Meldungen (Welt-y), werden wie Toasts im sichtbaren Bereich gehalten. */
  notices?: Notice[];
  /** Zusatzanzeige direkt unter dem HUD links (z. B. Wind). */
  badge?: ReactNode;
  /** Optionales HUD-Thema (opt-in pro Spiel); ohne Angabe bleibt das gemeinsame weisse HUD. Gleiche Höhe in jedem Thema. */
  theme?: "ocean" | "warehouse" | "workshop" | "sleigh";
  children: ReactNode;
};

export function GameShell(props: ShellProps) {
  useShellSound(props.game, props.showHint, props.lives, props.toasts);
  const sb = props.game ? STAGE_BG[props.game] : undefined;
  return (
    <PhoneFrame bg={sb ? `linear-gradient(to bottom, ${sb[0]} 50%, ${sb[1]} 50%)` : undefined}>
      <ShellStage {...props} />
    </PhoneFrame>
  );
}

/** Unterkante eines Elements in der Bühne (logische px), live nachgeführt. */
function useBottom(ref: React.RefObject<HTMLElement | null>, fallback: number, present = true) {
  const [h, setH] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) { setH(fallback); return; }
    const measure = () => setH(el.offsetTop + el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, fallback, present]);
  return h;
}

/** Flugbahn eines Herzens von (x, y) zum Herz-Chip oben rechts (Bühnen-px). */
const heartPath = (x: number, y: number, safeTop: number) =>
  `path("M ${x} ${y} Q ${Math.max(x, 220) + 40} ${Math.min(y, 300 + safeTop) - 60} 328 ${87 + safeTop}")`;

function ShellStage({
  game,
  score,
  center,
  lives,
  hint,
  showHint,
  hintTop,
  heartHint,
  heartProgress,
  toasts,
  notices,
  badge,
  theme,
  stage,
  children,
}: ShellProps) {
  const st = useStage();
  const dims = stageDims(game, st.viewH, st.safeTop, st.safeBottom);
  if (stage) stage.current = dims;
  const hudRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  /** Reiches HUD (Glas-Chips, plastische Herzen, Zähler mit Stufen-Fortschritt): Ozean (Tauchgang), Lager (Farbenlager), Werkstatt (Geschenkturm) oder Schlitten (Bescherung). */
  const themed =
    theme === "ocean" || theme === "warehouse" || theme === "workshop" || theme === "sleigh";
  const hudBottom = useBottom(hudRef, dims.hudBottom);
  const badgeBottom = useBottom(badgeRef, 0, !!badge);
  const [bannerBottom, setBannerBottom] = useState(0);
  const hasBanner = !!notices?.some((n) => n.variant === "banner");
  const safe = safeRect(dims.H, Math.max(hudBottom, badge ? badgeBottom : 0), SAFE_MARGIN, dims.safeBottom);
  const hintSafe = safeRect(dims.H, hudBottom, SAFE_MARGIN, dims.safeBottom);
  // Toasts weichen einem stehenden Banner («Farbwechsel!») nach unten aus, statt es zu überdecken.
  const toastSafe = hasBanner && bannerBottom > 0 ? { ...safe, top: Math.max(safe.top, bannerBottom + SAFE_MARGIN / 2) } : safe;
  // Spiel läuft: gestartet (Hinweis weg) und noch Herzen übrig; bei 0 Herzen wechselt jedes Spiel nach kurzer Pause zur Auswertung.
  const gameOver = !!game && !showHint && lives <= 0;
  const { paused, resume } = usePause(!!game && !showHint && lives > 0);
  return (
    <>
      <div data-world className="absolute inset-0 select-none touch-none" onPointerDownCapture={() => unlockAudio()}>{children}</div>
      {gameOver && <GameOverOverlay score={score} />}
      {paused && !gameOver && <PauseOverlay onResume={resume} />}

      {notices?.map((n) => {
        const p = { x: VIEW_W / 2, y: atY(n.y, dims) };
        return n.variant === "banner" ? (
          <SafeBox key={n.id} cx={p.x} top={p.y} safe={safe} opt={{ rotate: 5 }} onBottom={setBannerBottom} anchorClass="z-20" data-notice role="status" className="notice-banner px-7 py-2 text-[22px] font-black leading-7">
            {n.text}
          </SafeBox>
        ) : (
          <SafeBox key={n.id} cx={p.x} top={p.y} safe={safe} anchorClass="z-20" data-notice role="status" className="game-hint px-4 py-3 text-center text-sm font-extrabold leading-snug" style={{ width: 350, transform: "translateX(-50%)" }}>
            {n.text}
          </SafeBox>
        );
      })}

      {toasts.map((t) => {
        const p = { x: t.x, y: t.y };
        const wrap = t.text.length > TOAST_WRAP_CHARS;
        return (
          <SafeBox
            key={t.id}
            cx={p.x}
            top={p.y}
            safe={toastSafe}
            opt={{ rise: TOAST_RISE, pop: TOAST_POP }}
            anchorClass="z-20"
            data-toast
            className={`toast-pill ${t.tone === "bad" ? "toast-bad" : ""} px-3 py-1 text-sm ${wrap ? "whitespace-normal text-center" : "whitespace-nowrap"}`}
            style={wrap ? { maxWidth: TOAST_WRAP_WIDTH } : undefined}
          >
            {t.text}
          </SafeBox>
        );
      })}

      {showHint && hintTop !== undefined && (
        <TopHint top={atY(hintTop, dims)} safe={hintSafe} hint={hint} heartHint={heartHint} />
      )}
      {toasts
        .filter((t) => t.text === "+1 Herz" || t.fly === "heart")
        .map((t) => (
          <div
            key={t.id}
            aria-hidden="true"
            data-heart-flight
            className={`heart-flight pointer-events-none absolute left-0 top-0 z-30 ${t.fly ? "heart-flight-from" : ""}`}
            style={{
              offsetPath: t.fly
                ? heartPath(t.x, t.y, dims.safeTop)
                : `path("M 195 ${300 + dims.safeTop} Q 360 ${200 + dims.safeTop} 328 ${87 + dims.safeTop}")`,
            }}
          >
            {themed ? (
              <OceanHeart full size={30} />
            ) : (
              <Sprite asset={ASSETS.common.herzVoll} width={28} fallback={<HeartFallback full />} />
            )}
          </div>
        ))}

      <div
        ref={hudRef}
        data-hud
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 px-4 ${theme === "ocean" ? "hud-ocean" : theme === "warehouse" ? "hud-warehouse" : theme === "workshop" ? "hud-workshop" : theme === "sleigh" ? "hud-sleigh" : ""}`}
        style={{ paddingTop: 16 + dims.safeTop }}
      >
        <div className="flex items-center justify-between">
          <div className="flex h-10 items-center rounded-xl bg-sw-white px-3 shadow-sm">
            <Sprite asset={ASSETS.common.logo} width={110} fallback={<LogoFallback />} />
          </div>
          <div className="flex items-center gap-2">
            {game && <SoundButton ocean={themed} />}
            <Link
              to="/start"
              aria-label="Spiel schliessen"
              className={`pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full shadow-sm ${themed ? "hud-btn" : "bg-sw-white text-sw-black"}`}
            >
              <X className="h-5 w-5" />
            </Link>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <ScoreChip
            score={score}
            rich={themed}
            tiers={themed && game ? TIERS[game as GameSlug] : undefined}
          />
          <div className="flex min-w-0 flex-1 justify-center">{center}</div>
          <div className="hud-chip hud-hearts shrink-0 px-2.5 py-1.5">
            {themed ? <OceanHearts lives={lives} /> : <Hearts lives={lives} />}
            {heartProgress && (
              <div
                aria-label={`Herzserie ${heartProgress.count} von ${heartProgress.target}`}
                className="mt-1 flex items-center justify-center gap-1 text-[11px] font-extrabold leading-none tabular-nums text-sw-green"
              >
                {theme === "workshop" ? (
                  // Werkstatt: Serie als Sterne (je perfekte Landung einer), voll = Herz zurück
                  <>
                    {Array.from({ length: heartProgress.target }, (_, i) => (
                      <span
                        key={i}
                        aria-hidden="true"
                        className={`hud-star ${i < heartProgress.count ? "is-on" : ""}`}
                      >
                        ★
                      </span>
                    ))}
                    <span aria-hidden="true" className="hud-star-goal">
                      = ♥
                    </span>
                  </>
                ) : (
                  <>
                    {/* ein einziger Text im eigenen span: bleibt auch nach Seitenübersetzung (Google Translate) aktuell */}
                    <span aria-hidden="true">♥</span>{" "}
                    <span>{`${heartProgress.count}/${heartProgress.target}`}</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {badge && <div ref={badgeRef} data-badge className="pointer-events-none absolute left-4 z-10" style={{ top: 104 + dims.safeTop }}>{badge}</div>}

      {showHint && hintTop === undefined && (
        <div data-hint className="game-hint pointer-events-none absolute inset-x-5 z-10 px-4 py-3 text-center text-sm font-semibold leading-snug" style={{ bottom: 32 + dims.safeBottom }}>
          {hint}
          {heartHint && <div className="mt-2 text-xs font-extrabold text-sw-yellow">{heartHint}</div>}
          <div className="mt-1.5 text-xs font-bold opacity-70">Tippe zum Starten</div>
        </div>
      )}
    </>
  );
}

export function ComingSoon({ title, date }: { title: string; date: string }) {
  return (
    <GameShell score={0} lives={3} hint="" showHint={false} toasts={[]}>
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-sw-green-pale px-8 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-sw-green">{date}</p>
        <h1 className="text-3xl font-black">{title}</h1>
        <p className="text-sw-black/70">Dieses Spiel folgt im nächsten Schritt.</p>
        <Link to="/start" className="btn-outline pointer-events-auto px-6 py-3">
          Zurück zum Start
        </Link>
      </div>
    </GameShell>
  );
}
