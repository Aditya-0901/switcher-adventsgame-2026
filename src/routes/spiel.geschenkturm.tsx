import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { sfx } from "@/game/sound";
import { HEART_TARGETS } from "@/game/heart-series";
import { useEffect, useRef, useState } from "react";
import { GameShell, useToasts } from "@/components/game/GameShell";
import { isPaused } from "@/game/pause";
import { ASSETS } from "@/game/assets";
import { geschenkturmLayout, stageDims, type StageDims } from "@/game/viewport";
import { packagesFor } from "@/game/geschenkturm.config";
import { recordScore } from "@/game/storage";
import {
  W,
  applyFinSupport,
  applyLayout,
  createState,
  createWorld,
  hudCount,
  isRunning,
  randomFor,
  tap,
  update,
  type Events,
} from "@/game/geschenkturm.core";
import { GeschenkturmScene, withFinSupport } from "@/game/geschenkturm.scene";
import { GeschenkturmBackdrop, type BackdropApi } from "@/components/game/GeschenkturmBackdrop";
import "@/styles/geschenkturm.css";

/** Bewegung reduzieren (Systemeinstellung): Deko steht still, Effekte kürzer, kein Feuerwerk. */
const motionQuery = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

export const Route = createFileRoute("/spiel/geschenkturm")({
  head: () => ({
    meta: [
      { title: "Geschenkturm – Switcher Adventsgame" },
      {
        name: "description",
        content: "3. Advent: Staple pendelnde Pakete auf die Schwanzflosse des Switcher-Wals.",
      },
      { property: "og:title", content: "Geschenkturm – Switcher Adventsgame" },
      {
        property: "og:description",
        content: "3. Advent: Staple pendelnde Pakete auf die Schwanzflosse des Switcher-Wals.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Geschenkturm,
});

/**
 * Responsiv: Wal, Turm und Meer sind in 844er-Weltkoordinaten gerechnet und werden um world.shift (unten verankert)
 * plus Kamera verschoben gezeichnet; Aufhängung, Seil und hängendes Paket liegen in Bühnen-Koordinaten unter dem HUD.
 * Regeln/Zustand: geschenkturm.core.ts · Zeichnen: geschenkturm.scene.ts · hier nur Schleife, Eingabe, HUD.
 * Jede Runde hat ihre eigene Welt (Layout, Aufhängung, Walkontur) und eigenen Zufall – nichts bleibt zwischen Runden hängen.
 */

function Geschenkturm() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dropRef = useRef<() => void>(() => {});
  const stage = useRef<StageDims>(stageDims("geschenkturm", 844));
  const navigate = useNavigate();
  const { toasts, push } = useToasts();
  const backdrop = useRef<BackdropApi | null>(null);
  const [hud, setHud] = useState({
    score: 0,
    lives: 3,
    delivery: 1,
    count: 0,
    risk: 0,
    wind: 0,
    perfectStreak: 0,
  });
  const [showHint, setShowHint] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const world = createWorld();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mq = motionQuery();
    const scene = new GeschenkturmScene(!!mq?.matches);
    const onMotion = () => {
      scene.reduce = !!mq?.matches;
    };
    mq?.addEventListener?.("change", onMotion);
    let H = 844;
    let dimsKey = "";
    const relayout = () => {
      const d = stage.current;
      const k = `${d.H}|${d.hudBottom}|${d.safeBottom}`;
      if (k === dimsKey) return;
      dimsKey = k;
      H = d.H;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      applyLayout(world, geschenkturmLayout(d));
    };
    relayout();

    // Spiel- und Deko-Zufall aus einem Startwert je Runde (reproduzierbar, Töne/Meldungen verbrauchen ihn nicht).
    const seed = (Math.random() * 4294967296) >>> 0;
    const rnd = randomFor(seed);
    const s = createState(world, rnd);
    let navTimer = 0;

    if (import.meta.env.DEV) {
      // Entwickler-Zugriff für Werkzeuge/Tests: Zusatzfelder nicht aufzählbar, damit Kopien/JSON nur den Spielstand sehen.
      const layout = () => ({
        H,
        shift: world.shift,
        anchorY: world.anchor.y,
        minRope: world.minRope,
        minGap: world.minGap,
        gravity: world.gravity,
      });
      const extra = { seed, world, rnd, support: world.back, layout };
      for (const [k, value] of Object.entries(extra))
        Object.defineProperty(s, k, { value, enumerable: false, configurable: true });
      (window as unknown as { __gt?: unknown }).__gt = s;
    }

    const ev: Events = {
      sfx: (name) => sfx(name),
      toast: (text, x, y, kind) => push(text, x, y, kind),
      gameOver: (score) => recordScore("geschenkturm", score),
      // Erst wenn Turm und Pakete im Wasser sind, zum Ergebnis.
      roundEnd: () => {
        navTimer = window.setTimeout(
          () => navigate({ to: "/ergebnis/$spiel", params: { spiel: "geschenkturm" } }),
          700,
        );
      },
    };

    const stopFin = withFinSupport(ASSETS.common.wal.src, (support) =>
      applyFinSupport(world, support),
    );

    dropRef.current = () => {
      if (s.over || s.mode !== "swing") return;
      setShowHint(false);
      tap(s, world, ev);
    };

    let last = performance.now();
    let raf = 0;
    let lastHud = "";
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      relayout();
      if (!isPaused()) {
        if (isRunning(s)) update(s, world, dt, rnd, ev); // Pause: Spielstand eingefroren
        scene.update(dt, s, world); // Deko und Effekte ruhen in der Pause ebenfalls
        backdrop.current?.draw(dt, scene.reduce);
      }
      scene.render(ctx, s, world, H, dpr);
      const count = hudCount(s);
      const risk = Math.round(s.risk * 10) / 10;
      const wind = s.gustT > 0.15 ? s.gustDir : 0;
      const key = `${s.score}|${s.lives}|${s.delivery}|${count}|${risk}|${wind}|${s.perfectStreak}`;
      if (key !== lastHud) {
        lastHud = key;
        setHud({
          score: s.score,
          lives: s.lives,
          delivery: s.delivery,
          count,
          risk,
          wind,
          perfectStreak: s.perfectStreak,
        });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);

    const key = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) dropRef.current();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(navTimer);
      stopFin();
      mq?.removeEventListener?.("change", onMotion);
      window.removeEventListener("keydown", key);
    };
  }, [navigate, push]);

  return (
    <GameShell
      game="geschenkturm"
      stage={stage}
      score={hud.score}
      lives={hud.lives}
      toasts={toasts}
      theme="workshop"
      badge={
        hud.wind !== 0 ? (
          <div className="gt-wind" role="status">
            <div style={{ transform: hud.wind < 0 ? "scaleX(-1)" : undefined }}>
              <img
                src={ASSETS.bescherung.wind.src}
                alt=""
                width={56}
                height={24}
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            </div>
            Wind {hud.wind < 0 ? "←" : "→"}
          </div>
        ) : undefined
      }
      showHint={showHint}
      hintTop={(d) => geschenkturmLayout(d).anchorY + 80}
      heartHint="4× perfekt in Folge = 1 Herz zurück"
      heartProgress={{
        count: hud.perfectStreak % HEART_TARGETS.geschenkturm,
        target: HEART_TARGETS.geschenkturm,
      }}
      hint="Tippe (oder Leertaste), wenn das Geschenk genau über dem Turm schwebt. Staple genau – sonst wird der Turm wackelig."
      center={<CenterChip delivery={hud.delivery} count={hud.count} risk={hud.risk} />}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%" }}
        className="block"
        aria-label="Spielfeld: tippen oder Leertaste drücken, um das Geschenk fallen zu lassen"
        onPointerDown={() => dropRef.current()}
        onContextMenu={(e) => e.preventDefault()}
      />
      <GeschenkturmBackdrop api={backdrop} />
    </GameShell>
  );
}

/** HUD-Mitte: Lieferung, Fortschritt als Mini-Geschenke, Stabilitätsanzeige (Werte wie bisher; nur Darstellung). */
function CenterChip({ delivery, count, risk }: { delivery: number; count: number; risk: number }) {
  const of = packagesFor(delivery);
  const n = Math.min(count, of);
  const wobbly = risk > 0.78;
  const v = Math.max(0, Math.min(1, risk));
  const col = wobbly ? "#c8233a" : risk > 0.5 ? "#d08a10" : "#3f8a5a";
  const a = Math.PI * (1 - v);
  return (
    <div
      className="hud-chip gt-center tabular-nums"
      role="status"
      aria-label={`Lieferung ${delivery}: ${n} von ${of} Paketen, ${wobbly ? "wackelig" : "stabil"}`}
    >
      {/* ein einziger Text: bleibt auch nach Seitenübersetzung (Google Translate) aktuell */}
      <div className="gt-center-title" aria-hidden="true">
        {`Lieferung ${delivery}`}
      </div>
      <div className="gt-gifts" aria-hidden="true">
        {Array.from({ length: of }, (_, i) => (
          <i key={i} className={`${i < n ? "is-on" : ""} ${i === n - 1 ? "is-new" : ""}`} />
        ))}
      </div>
      <div className={`gt-gauge ${wobbly ? "is-wobbly" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 46 16">
          <path
            d="M5 15 A18 18 0 0 1 41 15"
            fill="none"
            stroke="#e8dcc4"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M5 15 A18 18 0 0 1 41 15"
            fill="none"
            stroke={col}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={`${(v * 56).toFixed(1)} 60`}
          />
          <line
            x1="23"
            y1="15"
            x2={(23 + Math.cos(a) * 15).toFixed(1)}
            y2={(15 - Math.sin(a) * 15).toFixed(1)}
            stroke="#1d1d1b"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <span style={{ color: col }}>{wobbly ? "Wackelig" : "Stabil"}</span>
      </div>
    </div>
  );
}
