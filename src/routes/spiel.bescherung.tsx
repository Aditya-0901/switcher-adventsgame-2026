import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { sfx } from "@/game/sound";
import { useEffect, useRef, useState } from "react";
import { GameShell, useToasts } from "@/components/game/GameShell";
import { isPaused } from "@/game/pause";
import { ASSETS } from "@/game/assets";
import { bescherungLayout, stageDims, toScreen, toWorld, type StageDims } from "@/game/viewport";
import { windAllowed } from "@/game/bescherung.config";
import {
  GRAV,
  LAUNCH,
  MAX_DRAG,
  MIN_DRAG,
  W,
  advance,
  chimney,
  createGame,
  drainEvents,
  start,
  tryThrow,
  type Drag,
} from "@/game/bescherung.core";
import { BescherungScene, type Quality } from "@/game/bescherung.scene";
import { recordScore } from "@/game/storage";
import { HEART_TARGETS } from "@/game/heart-series";
import "@/styles/bescherung.css";

export const Route = createFileRoute("/spiel/bescherung")({
  head: () => ({
    meta: [
      { title: "Bescherung – Switcher Adventsgame" },
      {
        name: "description",
        content:
          "4. Advent: Vom Schlitten des Weihnachtsmanns wirft der Wal Geschenke in die Kamine der Häuser.",
      },
      { property: "og:title", content: "Bescherung – Switcher Adventsgame" },
      {
        property: "og:description",
        content:
          "4. Advent: Vom Schlitten des Weihnachtsmanns wirft der Wal Geschenke in die Kamine der Häuser.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Bescherung,
});

const reduceQuery = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

/** Automatische Qualität wie in den anderen Spielen: bei länger langsamen Frames sparsamer, bei viel Reserve zurück. */
class QualityGovernor {
  tier: Quality = 0;
  private ema = 16.7;
  private slow = 0;
  private fast = 0;
  /** Rohe Frame-Zeit in ms; liefert true, wenn die Stufe wechselt. */
  sample(ms: number) {
    if (ms > 250) return false; // Tab-Wechsel o. ä.: kein Messwert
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
const dprFor = (tier: Quality) =>
  Math.min(window.devicePixelRatio || 1, tier === 0 ? 2 : tier === 1 ? 1.5 : 1);

/** Tastatur-Zielen: Startwert nach hinten oben (der Wal wirft nach hinten), Länge ≈ Kamin-Niveau. */
const KEY_AIM = { angle: -0.32, len: 128 } as const;
const KEY_TURN = 0.05;
const KEY_POWER = 8;

/**
 * Fairness: Die ganze Szene (Häuser, Strasse, Schlitten, Möwen, Flugbahnen) läuft in 844er-Weltkoordinaten wie auf der
 * Referenz; niedrige Bildschirme zeigen sie gleichmässig verkleinert (bescherungLayout, unten/rechts verankert).
 * Regeln und Physik: src/game/bescherung.core.ts; Zeichnen: src/game/bescherung.scene.ts.
 *
 * Werfen (wie im ursprünglichen Spiel): drücken, ziehen, loslassen – Richtung des Zugs = Wurfrichtung, Länge = Kraft
 * (MIN_DRAG … MAX_DRAG). Die Flugbahn ist nur während des Ziehens zu sehen. Tastatur: Pfeiltasten zielen, Leertaste/Enter wirft.
 */
function Bescherung() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const input = useRef<{
    down: (x: number, y: number, id?: number) => void;
    move: (x: number, y: number, id?: number) => void;
    up: (id?: number) => void;
    cancel: () => void;
  }>({ down: () => {}, move: () => {}, up: () => {}, cancel: () => {} });
  const navigate = useNavigate();
  const { toasts, push: pushStage } = useToasts();
  const stage = useRef<StageDims>(stageDims("bescherung", 844));
  const [hud, setHud] = useState({ score: 0, lives: 3, streak: 0, houses: 0, wind: 0 });
  const [showHint, setShowHint] = useState(true);

  // Seite als Bescherung markieren (Meldungs-/Hintergrund-Stil, auch neben dem Handy-Rahmen); beim Verlassen zurücksetzen.
  useEffect(() => {
    document.body.classList.add("bs-page");
    return () => document.body.classList.remove("bs-page");
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const governor = new QualityGovernor();
    const mq = reduceQuery();
    let reduce = !!mq?.matches;
    const onMq = () => (reduce = !!mq?.matches);
    mq?.addEventListener?.("change", onMq);
    let dpr = dprFor(governor.tier);
    let H = 844;
    let L = bescherungLayout(stage.current);
    let dimsKey = "";
    const relayout = (force = false) => {
      const d = stage.current;
      const k = `${d.H}|${d.hudBottom}|${d.safeBottom}`;
      if (k === dimsKey && !force) return;
      dimsKey = k;
      H = d.H;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      L = bescherungLayout(d);
    };
    relayout();

    // Zeitgesteuerte Folgen (Meldungen, Wechsel zum Ergebnis) enden mit dem Spiel – kein Sprung nach dem Verlassen.
    const timers = new Set<number>();
    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };
    /** Meldungen in Szenen-Koordinaten → Bühne. */
    const push = (text: string, x: number, y: number, tone?: "good" | "bad") => {
      const p = toScreen(L, x, y);
      pushStage(text, p.x, p.y, tone);
    };

    // Eine neue, unvorhersehbare Runde; im Entwicklungsmodus per window.__bsSeed reproduzierbar.
    const devSeed = import.meta.env.DEV
      ? (window as unknown as { __bsSeed?: number }).__bsSeed
      : undefined;
    const s = createGame(devSeed ?? Math.floor(Math.random() * 2 ** 31));
    const scene = new BescherungScene(H, s.seed ^ 0x2545f491);
    /** Tastatur-Zielen (Welt-px relativ), sichtbar bis zum Wurf. */
    let keyAim: { angle: number; len: number } | null = null;
    let dragId: number | undefined;
    const keyDrag = (): Drag | null =>
      keyAim
        ? {
            sx: 0,
            sy: 0,
            x: Math.sin(keyAim.angle) * keyAim.len,
            y: -Math.cos(keyAim.angle) * keyAim.len,
          }
        : null;
    if (import.meta.env.DEV)
      Object.assign(window, {
        __bs: s,
        __bsGeo: {
          chimney: (h: { x: number; v: number }) => chimney(s.geo, h),
          LAUNCH,
          GRAV,
          layout: () => ({ H, ...L }),
          input,
          quality: () => governor.tier,
        },
      });

    const begin = () => {
      if (s.started) return false;
      start(s);
      setShowHint(false);
      return true;
    };
    input.current = {
      // Bühne → Welt: Zugvektor in Weltkoordinaten, damit der gleiche Wurf auf jedem Bildschirm gleich fliegt.
      down: (px, py, id) => {
        const { x, y } = toWorld(L, px, py);
        if (begin()) return; // erster Tipp startet nur
        if (s.over || isPaused() || s.drag) return; // ein Zug zur Zeit (zweiter Finger zählt nicht)
        keyAim = null;
        dragId = id;
        s.drag = { sx: x, sy: y, x, y };
      },
      move: (px, py, id) => {
        if (!s.drag || id !== dragId) return;
        const w = toWorld(L, px, py);
        s.drag.x = w.x;
        s.drag.y = w.y;
      },
      up: (id) => {
        if (id !== dragId) return;
        const d = s.drag;
        s.drag = null;
        dragId = undefined;
        if (!d || isPaused()) return; // pausiert: kein Wurf
        tryThrow(s, d); // zu kurz oder nicht nach oben: kein Wurf (Tippen wirft nie)
      },
      cancel: () => {
        s.drag = null;
        dragId = undefined;
      },
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.code;
      const throwKey = k === "Space" || k === "Enter" || k === "NumpadEnter";
      const arrow = k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown";
      if (!throwKey && !arrow) return;
      if (isPaused()) return; // die Pause behandelt ihre Tasten selbst
      e.preventDefault();
      if (begin()) return;
      if (s.over || s.drag) return;
      if (arrow) {
        const a = keyAim ?? { ...KEY_AIM };
        if (keyAim) {
          if (k === "ArrowLeft") a.angle -= KEY_TURN;
          if (k === "ArrowRight") a.angle += KEY_TURN;
          if (k === "ArrowUp") a.len += KEY_POWER;
          if (k === "ArrowDown") a.len -= KEY_POWER;
        }
        a.angle = Math.max(-1.3, Math.min(1.3, a.angle));
        a.len = Math.max(MIN_DRAG + 4, Math.min(MAX_DRAG, a.len));
        keyAim = a;
        return;
      }
      if (e.repeat) return;
      if (!keyAim) keyAim = { ...KEY_AIM }; // ohne Zielen: Standardwurf nach hinten
      const d = keyDrag()!;
      if (tryThrow(s, d)) keyAim = null; // Vorschau verschwindet nach dem Wurf
    };
    window.addEventListener("keydown", onKey);

    const handleEvents = () => {
      for (const e of drainEvents(s)) {
        if (e.kind === "sfx") sfx(e.name);
        else if (e.kind === "toast") {
          const { text, x, y, tone } = e;
          if (e.delay) later(e.delay, () => push(text, x, y, tone));
          else push(text, x, y, tone);
        } else if (e.kind === "throw") scene.onThrow();
        else if (e.kind === "delivered") scene.onDelivered(e.x, e.y, e.gold);
        else if (e.kind === "over") {
          s.drag = null;
          keyAim = null;
          recordScore("bescherung", s.score);
          later(900, () => navigate({ to: "/ergebnis/$spiel", params: { spiel: "bescherung" } }));
        }
      }
    };

    let last = performance.now();
    let raf = 0;
    let lastHud = "";
    const step = (now: number) => {
      const raw = now - last;
      const dt = Math.min(0.05, raw / 1000);
      last = now;
      if (governor.sample(raw)) {
        dpr = dprFor(governor.tier);
        relayout(true);
      } else relayout();
      if (isPaused()) {
        s.drag = null; // Pause: Spielstand eingefroren, angefangenen Wurf verwerfen
        dragId = undefined;
      } else if (!s.over) {
        if (s.started) advance(s, dt);
        scene.update(dt, s, H, s.started, reduce);
      }
      handleEvents();
      scene.draw(ctx, { s, L, H, quality: governor.tier, reduce, aim: s.drag ?? keyDrag() });
      const wind = windAllowed(s.t) ? Math.sign(s.wind) : 0;
      const key = `${s.score}|${s.lives}|${s.streak}|${s.delivered}|${wind}`;
      if (key !== lastHud) {
        lastHud = key;
        setHud({ score: s.score, lives: s.lives, streak: s.streak, houses: s.delivered, wind });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      mq?.removeEventListener?.("change", onMq);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, [navigate, pushStage]);

  const toLogical = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.width) * W] as const;
  };

  return (
    <GameShell
      game="bescherung"
      theme="sleigh"
      stage={stage}
      score={hud.score}
      lives={hud.lives}
      toasts={toasts}
      badge={
        hud.wind !== 0 ? (
          <div className="hud-chip flex items-center gap-1 px-2 py-1 text-xs font-extrabold">
            <div style={{ transform: hud.wind < 0 ? "scaleX(-1)" : undefined }}>
              <img
                src={ASSETS.bescherung.wind.src}
                alt=""
                width={80}
                height={34}
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            </div>
            {/* ein einziger Text im eigenen span: der Pfeil bleibt auch nach Seitenübersetzung beim Richtungswechsel aktuell */}
            <span>{`Wind ${hud.wind < 0 ? "←" : "→"}`}</span>
          </div>
        ) : undefined
      }
      showHint={showHint}
      hintTop={(d) => toScreen(bescherungLayout(d), 0, 330).y}
      hint="Drücken, nach oben ziehen, loslassen: Je weiter du ziehst, desto weiter fliegt das Geschenk. Der Wal wirft nach hinten in die Kamine – kein Haus darf leer ausgehen. Tastatur: Pfeiltasten zielen, Leertaste wirft."
      heartHint={`${HEART_TARGETS.bescherung} Häuser in Folge beliefert = 1 Herz zurück`}
      heartProgress={{
        count: hud.streak % HEART_TARGETS.bescherung,
        target: HEART_TARGETS.bescherung,
      }}
      center={
        <div className="hud-chip bs-center px-3 py-1.5 text-center text-sm font-extrabold tabular-nums">
          {/* Seitenübersetzung (z. B. Google Translate) ersetzt Textknoten: hier wird nie ein Element neben
              einen Textknoten eingefügt – das Schild ist immer da und nur versteckt, der Text hat ein eigenes span.
              Je ein einziger Text pro span: React ersetzt dann den ganzen Inhalt, die Zahl bleibt auch übersetzt aktuell. */}
          <span className="bs-streak" hidden={hud.streak < 3}>
            {`Serie ×${hud.streak}`}
          </span>
          <span>{`Häuser ${hud.houses}`}</span>
        </div>
      }
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", touchAction: "none" }}
        className="block select-none"
        onPointerDown={(e) => {
          if (e.button > 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          input.current.down(...toLogical(e), e.pointerId);
        }}
        onPointerMove={(e) => input.current.move(...toLogical(e), e.pointerId)}
        onPointerUp={(e) => input.current.up(e.pointerId)}
        onPointerCancel={() => input.current.cancel()}
        onLostPointerCapture={(e) => {
          // Browser hat die Berührung übernommen (Geste, Systemdialog): Zug ohne Wurf verwerfen
          if (e.pointerType !== "mouse") input.current.cancel();
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
    </GameShell>
  );
}
