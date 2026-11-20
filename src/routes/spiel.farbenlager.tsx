import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameShell, useToasts } from "@/components/game/GameShell";
import { HEART_TARGETS } from "@/game/heart-series";
import { isPaused } from "@/game/pause";
import { sfx, sfxAfter } from "@/game/sound";
import { recordScore } from "@/game/storage";
import { bandToScreen, farbenlagerLayout, stageDims, type StageDims } from "@/game/viewport";
import {
  multiplier,
  nextAbove,
  pickProduct,
  swipeTarget,
  type Pos,
} from "@/game/farbenlager.config";
import {
  PW,
  createState,
  dismissTrap,
  sortItem,
  stepGame,
  type Events,
  type Item,
  type Notice,
} from "@/game/farbenlager.core";
import { FarbenlagerScene, type Quality } from "@/game/farbenlager.scene";
import { prefersReducedMotion } from "@/game/tauchgang.fx";
import "@/styles/farbenlager.css";

export const Route = createFileRoute("/spiel/farbenlager")({
  head: () => ({
    meta: [
      { title: "Farbenlager – Switcher Adventsgame" },
      {
        name: "description",
        content: "2. Advent: Sortiere Switcher-Shirts und -Westen in die richtige Farbkiste.",
      },
      { property: "og:title", content: "Farbenlager – Switcher Adventsgame" },
      {
        property: "og:description",
        content: "2. Advent: Sortiere Switcher-Shirts und -Westen in die richtige Farbkiste.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Farbenlager,
});

const W = 390;
/** Nach dem letzten Herz: so lange bleibt das Lager stehen, dann folgt die Auswertung (wie bisher). */
const RESULT_DELAY_MS = 900;
const NOTICE_TEXT: Record<Notice, string> = {
  faster: "Schneller!",
  newColors: "Neue Farben: Blanc & Marine",
  noWarning: "Ab jetzt ohne Vorwarnung!",
  maxSpeed: "Höchsttempo!",
};
const MULT_STEPS = [5, 10, 20];

/** Serie: Multiplikator, Anzahl in Folge und Weg bis zur nächsten Stufe (×2 ab 5, ×3 ab 10, ×4 ab 20). */
function StreakMeter({ streak, pulse }: { streak: number; pulse: "up" | "broken" | null }) {
  const mult = multiplier(streak);
  const next = MULT_STEPS.find((n) => streak < n);
  const prev = [0, ...MULT_STEPS].filter((n) => n <= streak).at(-1) ?? 0;
  const progress = next ? (streak - prev) / (next - prev) : 1;
  return (
    <div
      data-streak={streak}
      aria-label={`Serie: ${streak} in Folge, Punkte ×${mult}`}
      className={`wh-streak ${mult >= 2 ? "is-hot" : ""} ${mult >= 4 ? "is-max" : ""} ${pulse === "up" ? "is-up" : pulse === "broken" ? "is-broken" : ""}`}
    >
      {/* je ein einziger Text pro Element: bleibt auch nach Seitenübersetzung (Google Translate) aktuell */}
      <span className="wh-mult" aria-hidden="true">
        {`×${mult}`}
      </span>
      <span className="wh-streak-text" aria-hidden="true">
        <span className="wh-streak-count">{`${streak} in Folge`}</span>
        <span className="wh-streak-next">
          {next ? `×${multiplier(next)} ab ${next}` : "Höchste Stufe"}
        </span>
        <span className="wh-streak-bar">
          <i style={{ transform: `scaleX(${progress.toFixed(3)})` }} />
        </span>
      </span>
    </div>
  );
}

/** Automatische Qualität: bei länger langsamen Frames sparsamer, bei viel Reserve wieder zurück. */
class QualityGovernor {
  tier: Quality = 0;
  private ema = 16.7;
  private slow = 0;
  private fast = 0;
  sample(ms: number) {
    if (ms > 250) return false;
    this.ema = this.ema * 0.94 + ms * 0.06;
    if (this.ema > 22) {
      this.slow += ms;
      this.fast = 0;
    } else if (this.ema < 14.5) {
      this.fast += ms;
      this.slow = 0;
    } else this.slow = this.fast = 0;
    if (this.slow > 2000 && this.tier < 2) {
      this.tier = (this.tier + 1) as Quality;
      this.slow = 0;
      return true;
    }
    if (this.fast > 9000 && this.tier > 0) {
      this.tier = (this.tier - 1) as Quality;
      this.fast = 0;
      return true;
    }
    return false;
  }
}

/** Zeiger-ID (jsdom/alte Browser liefern evtl. keine): ein einziger Zeiger gilt dann als «1». */
const pid = (e: { pointerId?: number }) => (typeof e.pointerId === "number" ? e.pointerId : 1);

function Farbenlager() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StageDims>(stageDims("farbenlager", 844));
  const startedRef = useRef(false);
  /** Aktiver Wisch: nur der erste Finger/Zeiger zählt; weitere überschreiben ihn nicht. */
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const inputRef = useRef({
    down: (_x: number, _y: number) => {},
    dismiss: (): boolean => false,
    swipe: (_dx: number, _dy: number) => {},
    cancel: () => {},
  });
  const navigate = useNavigate();
  const { toasts, push } = useToasts();
  const [hud, setHud] = useState({ score: 0, lives: 3, streak: 0 });
  const [pulse, setPulse] = useState<{ kind: "up" | "broken"; n: number } | null>(null);
  const [showHint, setShowHint] = useState(true);
  const [showTrapHint, setShowTrapHint] = useState(false);
  const [colorWarn, setColorWarn] = useState(false);
  const [keyboard, setKeyboard] = useState(false);

  const start = useCallback(() => {
    startedRef.current = true;
    setShowHint(false);
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia === "function")
      setKeyboard(window.matchMedia("(pointer: fine)").matches);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const scene = new FarbenlagerScene(ctx);
    const governor = new QualityGovernor();
    const reduce = { on: prefersReducedMotion() };
    const dprFor = (q: Quality) => Math.min(window.devicePixelRatio || 1, q === 2 ? 1.25 : 2);
    let H = 844;
    let L = farbenlagerLayout(stage.current);
    let dimsKey = "";
    const relayout = () => {
      const d = stage.current;
      const dpr = dprFor(governor.tier);
      const k = `${d.H}|${d.hudBottom}|${d.safeBottom}|${dpr}`;
      if (k === dimsKey) return;
      dimsKey = k;
      H = d.H;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      L = farbenlagerLayout(d);
      scene.resize(H, L, dpr);
    };
    relayout();

    const s = createState(Math.random);
    const ui = {
      grabbed: null as Item | null,
      grabOrigin: null as { x: number; y: number } | null,
      kbSel: null as Item | null,
      glow: 0,
      anim: 0,
    };
    if (import.meta.env.DEV)
      (window as unknown as { __fl: unknown }).__fl = { s, ui, layout: () => ({ H, ...L }) };

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const onMotion = () => {
      reduce.on = !!motionQuery?.matches;
      scene.parts.density = reduce.on ? 0.4 : 1;
    };
    onMotion();
    motionQuery?.addEventListener?.("change", onMotion);

    // ---------- Rückmeldungen auf Spielereignisse ----------
    let navTimer = 0;
    /** Serie vor der gerade verarbeiteten Aktion (der Zustand ist beim Ereignis schon zurückgesetzt). */
    let prevStreak = 0;
    const boxToastX = (pos: Pos) => Math.min(330, Math.max(60, L.box[pos].x + L.box[pos].w / 2));
    const events: Events = {
      reward: ({ it, pos, pts, multUp, heart, bonus }) => {
        prevStreak = s.streak;
        if (pos) {
          sfx("correct");
          push(`+${pts}`, boxToastX(pos), L.box[pos].y - 30);
          scene.sorted(it, pos, true, reduce.on);
        } else {
          sfx("passOk");
          push(`Richtig gelassen +${pts}`, 195, L.band.y + L.band.h - 60);
          scene.passed(it, true, reduce.on);
        }
        scene.burst(pos, multUp || heart);
        if (multUp) {
          sfxAfter("combo", 120);
          setPulse((p) => ({ kind: "up", n: (p?.n ?? 0) + 1 }));
        }
        if (heart) push(bonus ? "Herzen voll +20" : "+1 Herz", 195, 300);
      },
      lose: ({ it, pos, why, text, trueColor }) => {
        sfx("wrong");
        // Eine laufende Serie (ab ×2) ist gerissen: eigener Klang und Rütteln der Serien-Anzeige.
        if (prevStreak >= 5) {
          sfxAfter("streakBreak", 90);
          setPulse((p) => ({ kind: "broken", n: (p?.n ?? 0) + 1 }));
        }
        prevStreak = 0;
        push(
          text,
          why === "trap" ? 195 : pos ? boxToastX(pos) : 195,
          pos ? L.box[pos].y - 30 : L.band.y + L.band.h - 60,
          "bad",
        );
        if (pos) scene.sorted(it, pos, false, reduce.on);
        else scene.passed(it, false, reduce.on);
        if (why === "trap" && pos && trueColor) scene.trapMistake(pos, trueColor);
      },
      over: () => {
        recordScore("farbenlager", s.score);
        navTimer = window.setTimeout(
          () => navigate({ to: "/ergebnis/$spiel", params: { spiel: "farbenlager" } }),
          RESULT_DELAY_MS,
        );
      },
      changeWarn: () => sfx("colorWarn"),
      changeApply: (affected, from) => {
        sfx("boxSwap");
        scene.swapped(affected, from, s.labels, reduce.on);
      },
      trapIntro: (positions) => {
        scene.trapPositions = positions;
        setShowTrapHint(true);
      },
      notice: (n) => {
        push(NOTICE_TEXT[n], 195, 120);
        if (n === "maxSpeed") sfx("maxSpeed");
      },
    };

    // ---------- Eingabe ----------
    const onBand = () => s.items;
    const cyOf = (it: Item) => bandToScreen(L, it.y + it.h / 2);
    const views = () =>
      onBand().map((it) => {
        const h = it.h * L.itemScale;
        return { it, y: cyOf(it) - h / 2, h };
      });
    const target = () => {
      if (ui.grabbed && s.items.includes(ui.grabbed)) return ui.grabbed;
      if (ui.kbSel && s.items.includes(ui.kbSel)) return ui.kbSel;
      return onBand().reduce<Item | null>((a, b) => (!a || b.y > a.y ? b : a), null);
    };
    const release = () => {
      ui.grabbed = null;
      ui.grabOrigin = null;
    };
    const sort = (pos: Pos) => {
      if (s.over) return;
      if (dismissTrap(s)) {
        setShowTrapHint(false);
        return;
      }
      if (!startedRef.current) {
        start();
        return;
      }
      const it = target();
      release();
      ui.kbSel = null;
      if (!it) return;
      sfx("swipe");
      sortItem(s, it, pos, Math.random, events);
    };
    inputRef.current = {
      down: (x, y) => {
        const pw = PW * L.itemScale;
        ui.grabbed = pickProduct(views(), x, y, W / 2 - pw / 2, pw)?.it ?? null;
        ui.kbSel = null;
        ui.glow = ui.grabbed ? 1 : 0;
        const it = ui.grabbed ?? target();
        ui.grabOrigin = it ? { x: W / 2, y: cyOf(it) } : null;
      },
      swipe: (dx, dy) => {
        const it = target();
        const origin =
          ui.grabOrigin ?? (it ? { x: W / 2, y: cyOf(it) } : { x: W / 2, y: L.band.y });
        ui.grabOrigin = null;
        const pos = swipeTarget(origin, dx, dy, L.box);
        if (pos) sort(pos);
        else release();
      },
      cancel: release,
      dismiss: () => {
        if (!dismissTrap(s)) return false;
        setShowTrapHint(false);
        return true;
      },
    };

    // ---------- Schleife ----------
    let last = performance.now();
    let raf = 0;
    let lastHud = "";
    let lastPending = false;
    let lastTrap = false;
    const frame = (now: number) => {
      const rawMs = now - last;
      const dt = Math.min(0.05, Math.max(0, rawMs) / 1000);
      last = now;
      relayout();
      if (isPaused()) {
        // Pause: Spielstand eingefroren; angefangenen Wisch verwerfen, damit nach dem Fortsetzen nichts einsortiert wird.
        gesture.current = null;
        release();
      } else {
        if (startedRef.current) {
          stepGame(s, dt, Math.random, events);
        }
        if (!reduce.on) ui.anim += dt;
        if (!ui.grabbed) ui.glow = Math.max(0, ui.glow - dt / 0.25);
        scene.tick(dt);
      }
      scene.render({
        s,
        layout: L,
        anim: ui.anim,
        reduce: reduce.on,
        quality: governor.tier,
        started: startedRef.current,
        highlight: { it: ui.kbSel ?? ui.grabbed, k: ui.kbSel ? 1 : ui.glow },
      });
      if (governor.sample(rawMs)) relayout();
      if (!!s.pending !== lastPending) {
        lastPending = !!s.pending;
        setColorWarn(lastPending);
      }
      const trap = s.trapPause > 0;
      if (trap !== lastTrap) {
        lastTrap = trap;
        if (!trap) setShowTrapHint(false);
      }
      const key = `${s.score}|${s.lives}|${s.streak}`;
      if (key !== lastHud) {
        lastHud = key;
        setHud({ score: s.score, lives: s.lives, streak: s.streak });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const KEY: Record<string, Pos> = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down" };
    const keydown = (e: KeyboardEvent) => {
      if (e.code === "ArrowUp") {
        e.preventDefault();
        if (e.repeat || s.over || !startedRef.current || s.trapPause > 0) return;
        ui.grabbed = null;
        ui.kbSel = nextAbove(onBand(), ui.kbSel);
        return;
      }
      const p = KEY[e.code];
      if (!p) return;
      e.preventDefault();
      if (e.repeat) return;
      ui.grabbed = null; // Tastatur wirkt auf das unterste Teil bzw. die per Pfeil hoch gewählte Auswahl
      sort(p);
    };
    // Fenster verliert den Fokus: angefangenen Wisch verwerfen (kein ungewolltes Einsortieren beim Zurückkehren).
    const blur = () => {
      gesture.current = null;
      release();
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("blur", blur);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(navTimer);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("blur", blur);
      motionQuery?.removeEventListener?.("change", onMotion);
      gesture.current = null;
    };
  }, [navigate, push, start]);

  const toLogical = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * W) / r.width,
      y: ((e.clientY - r.top) * W) / r.width,
      k: W / r.width,
    };
  };

  return (
    <GameShell
      game="farbenlager"
      theme="warehouse"
      stage={stage}
      score={hud.score}
      lives={hud.lives}
      toasts={toasts}
      showHint={showHint}
      hintTop={(d) => {
        const b = farbenlagerLayout(d).band;
        return b.y + b.h * 0.54;
      }}
      notices={[
        ...(colorWarn
          ? [
              {
                id: "farbwechsel",
                text: "Farbwechsel!",
                y: (d: StageDims) => d.hudBottom - 21,
                variant: "banner" as const,
              },
            ]
          : []),
        ...(showTrapHint
          ? [
              {
                id: "falle",
                text: "Achtung: Die Schrift kann lügen – nur die Farbe der Kiste zählt!",
                y: (d: StageDims) => {
                  const b = farbenlagerLayout(d).band;
                  return b.y + b.h * 0.4;
                },
                variant: "box" as const,
              },
            ]
          : []),
      ]}
      heartHint="10 richtige in Folge = 1 Herz zurück"
      heartProgress={{
        count: hud.streak % HEART_TARGETS.farbenlager,
        target: HEART_TARGETS.farbenlager,
      }}
      hint={`Wische jedes Teil in die Kiste seiner Farbe. Die Farbe der Kiste zählt, nicht die Schrift. Teile ohne passende Kiste lässt du durchlaufen. Wische direkt auf dem Teil, das du einsortieren willst.${keyboard ? " Tastatur: ← ↓ → sortiert, ↑ wählt das nächste Teil." : ""}`}
      center={
        showHint ? null : (
          <StreakMeter key={pulse?.n ?? 0} streak={hud.streak} pulse={pulse?.kind ?? null} />
        )
      }
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%" }}
        className="block"
        onPointerDown={(e) => {
          if (gesture.current) return; // zweiter Finger: der laufende Wisch bleibt gültig
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          if (!startedRef.current) {
            start();
            return;
          }
          if (inputRef.current.dismiss()) return; // Tippen beendet die Lernpause der Falle (wie bisher)
          const p = toLogical(e);
          gesture.current = { id: pid(e), x: e.clientX, y: e.clientY };
          inputRef.current.down(p.x, p.y);
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g || g.id !== pid(e)) return;
          gesture.current = null;
          const k = toLogical(e).k;
          inputRef.current.swipe((e.clientX - g.x) * k, (e.clientY - g.y) * k);
        }}
        onPointerCancel={(e) => {
          if (gesture.current?.id !== pid(e)) return;
          gesture.current = null;
          inputRef.current.cancel();
        }}
        onLostPointerCapture={(e) => {
          if (gesture.current?.id !== pid(e)) return;
          gesture.current = null;
          inputRef.current.cancel();
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
    </GameShell>
  );
}
