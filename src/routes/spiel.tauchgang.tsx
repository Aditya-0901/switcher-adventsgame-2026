import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { GameShell, useToasts, type ToastTone } from "@/components/game/GameShell";
import { ASSETS, getImage } from "@/game/assets";
import { alphaMask, getMask } from "@/game/collision";
import { isPaused } from "@/game/pause";
import { sfx } from "@/game/sound";
import { recordScore } from "@/game/storage";
import { MILESTONE_TEXT, SURF, WH, WW, WX } from "@/game/tauchgang.config";
import {
  createState,
  idle,
  objectPose,
  stepGame,
  type Env,
  type HitWhy,
  type Masks,
  type Obj,
} from "@/game/tauchgang.core";
import { skyState } from "@/game/tauchgang.daynight";
import {
  airLevel,
  Flyers,
  HEART_FLIGHT_MS,
  nextStreak,
  OCEAN,
  Particles,
  prefersReducedMotion,
  scoreTarget,
  Shake,
  shownLives,
  streakPitch,
  whaleAngle,
} from "@/game/tauchgang.fx";
import { Scene, type Quality, type WhaleFx } from "@/game/tauchgang.scene";
import {
  stageDims,
  tauchgangLayout,
  toScreen,
  type StageDims,
  type WorldView,
} from "@/game/viewport";

export const Route = createFileRoute("/spiel/tauchgang")({
  head: () => ({
    meta: [
      { title: "Tauchgang – Switcher Adventsgame" },
      { name: "description", content: "1. Advent: Tauche mit dem Switcher-Wal unter dem Eis." },
      { property: "og:title", content: "Tauchgang – Switcher Adventsgame" },
      {
        property: "og:description",
        content: "1. Advent: Tauche mit dem Switcher-Wal unter dem Eis.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Tauchgang,
});

const W = 390;
/** Nach dem letzten Herz: so lange läuft die Spielende-Animation, dann folgt die Auswertung. */
const RESULT_DELAY_MS = 1300;

/** Luftanzeige: wird direkt aus der Spielschleife gesetzt (kein React-Render pro Prozent). */
function AirGauge({ gaugeRef }: { gaugeRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={gaugeRef}
      data-air
      data-level="ok"
      role="meter"
      aria-label="Luft"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={100}
      className="hud-chip air-gauge"
    >
      <svg className="air-icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="6" cy="9.5" r="4.2" />
        <circle cx="12.2" cy="4.2" r="2.3" />
      </svg>
      <span className="air-label">Luft</span>
      <div className="air-track">
        <div className="air-fill" />
        <div className="air-ticks" />
      </div>
    </div>
  );
}

/** Automatische Qualität: bei länger langsamen Frames eine Stufe sparsamer, bei viel Reserve wieder zurück. */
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

function Tauchgang() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gaugeRef = useRef<HTMLDivElement>(null);
  /** Aktive Finger/Mauszeiger (Mehrfach-Touch: erst loslassen, wenn alle weg sind) und gehaltene Taste. */
  const pointers = useRef(new Set<number>());
  const keyHeld = useRef(false);
  const stage = useRef<StageDims>(stageDims("tauchgang", 844));
  const started = useRef(false);
  const navigate = useNavigate();
  const { toasts, push: pushStage } = useToasts();
  // Nur Punkte und Herzen gehen über React (selten); die Luft setzt die Schleife direkt im DOM.
  const [hud, setHud] = useState({ score: 0, lives: 3 });
  const [showHint, setShowHint] = useState(true);

  const press = useCallback(() => {
    started.current = true;
    setShowHint(false);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const params = new URLSearchParams(window.location.search);
    const debug = params.get("debug") === "1";
    const colors = getComputedStyle(document.documentElement);
    const css = (v: string) => colors.getPropertyValue(v).trim();
    const scene = new Scene(ctx, {
      ink: css("--ice-outline"),
      shadow: css("--ice-shadow"),
      underwater: css("--ice-underwater"),
      debugWhale: css("--sw-yellow"),
      debugObstacle: css("--collision-debug"),
    });
    const holding = () => pointers.current.size > 0 || keyHeld.current;
    const releaseAll = () => {
      pointers.current.clear();
      keyHeld.current = false;
    };

    // ---------- Spielzustand (Regeln: tauchgang.core.ts / tauchgang.config.ts) ----------
    const masks: Masks = {
      whale: () => getMask(ASSETS.common.wal, WW, WH, 4, "whale"),
      floe: (w, h) => getMask(ASSETS.tauchgang.eisscholle, w, h),
      obj: (o) =>
        getMask(
          o.asset,
          o.w,
          o.h,
          0,
          o.kind === "rock" ? "rock" : o.kind === "shark" ? "shark" : "rect",
        ),
      solid: alphaMask([255, 255, 255, 255], 2, 2),
    };
    const s = createState(Math.random);
    for (const a of [
      ASSETS.common.wal,
      ASSETS.tauchgang.eisscholle,
      ASSETS.tauchgang.hai,
      ...ASSETS.tauchgang.fels,
    ])
      getImage(a);

    const governor = new QualityGovernor();
    const reduce = { on: prefersReducedMotion() };
    const dprFor = (q: Quality) => Math.min(window.devicePixelRatio || 1, q === 2 ? 1.25 : 2);
    let H = 844;
    let V: WorldView = tauchgangLayout(stage.current);
    let dimsKey = "";
    const relayout = () => {
      const d = stage.current;
      const dpr = dprFor(governor.tier);
      const key = `${d.H}|${d.hudBottom}|${d.safeBottom}|${dpr}`;
      if (key === dimsKey) return;
      dimsKey = key;
      H = d.H;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      V = tauchgangLayout(d);
      scene.resize(H, V, dpr);
    };
    relayout();
    const env: Env = { rnd: Math.random, masks, left: V.left };

    if (import.meta.env.DEV)
      Object.assign(window as unknown as Record<string, unknown>, {
        __dive: Object.assign(s, {
          layout: () => ({ H, ...V, surf: toScreen(V, 0, SURF).y }),
        }),
        __tg: {
          sky: () => skyState(s.t),
          quality: () => governor.tier,
          hold: () => holding(),
        },
      });

    // ---------- Effekte (nur Darstellung; eigener Zufall) ----------
    const parts = new Particles(200);
    const flyers = new Flyers();
    const shake = new Shake();
    const fx: WhaleFx = {
      swim: 0,
      squash: 0,
      flash: 0,
      flashKind: "hit",
      gulp: 0,
      recoil: 0,
      dodge: 0,
      joy: 0,
    };
    const fxT = { trail: 0, puff: 0, streak: 0, lastCollect: -99 };
    let anim = 0;
    const applyMotion = () => {
      parts.density = reduce.on ? 0.4 : 1;
    };
    applyMotion();
    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const onMotion = () => {
      reduce.on = !!motionQuery?.matches;
      applyMotion();
    };
    motionQuery?.addEventListener?.("change", onMotion);

    /** Punkt am Wal (relativ zur Mitte, ungedreht) in Weltkoordinaten. */
    const onWhale = (dx: number, dy: number) => {
      const a = whaleAngle(s.vy),
        c = Math.cos(a),
        si = Math.sin(a);
      return { x: WX + dx * c - dy * si, y: s.y + dx * si + dy * c };
    };
    const push = (text: string, x: number, y: number, tone?: ToastTone, fly?: "heart") => {
      const p = toScreen(V, x, y);
      pushStage(text, p.x, p.y, tone, fly);
    };

    // ---------- Luftanzeige im DOM ----------
    let airShown = -1;
    let levelShown = "";
    const setAirUi = (air: number) => {
      const g = gaugeRef.current;
      if (!g) return;
      const v = Math.round(air * 200);
      if (v === airShown) return;
      airShown = v;
      const fill = g.querySelector<HTMLElement>(".air-fill");
      if (fill) fill.style.transform = `scaleX(${(v / 200).toFixed(3)})`;
      g.setAttribute("aria-valuenow", String(Math.round(air * 100)));
      const level = airLevel(air);
      if (level !== levelShown) {
        levelShown = level;
        g.setAttribute("data-level", level);
      }
    };
    let refillTimer = 0;
    /** Einmal-Animation am Luft-Chip neu starten und danach die Klasse wieder entfernen. */
    const restartClass = (cls: string, ms: number) => {
      const g = gaugeRef.current;
      if (!g) return;
      g.classList.remove(cls);
      void g.offsetWidth; // Animation neu starten
      g.classList.add(cls);
      window.clearTimeout(refillTimer);
      refillTimer = window.setTimeout(() => g.classList.remove(cls), ms);
    };

    // ---------- Reaktionen auf Spielereignisse ----------
    const collectFx = (o: Obj) => {
      const p = objectPose(o);
      const cx = p.x + p.w / 2,
        cy = p.y + p.h / 2;
      parts.emit("ring", cx, cy, {
        n: 1,
        speed: [0, 0],
        size: [46, 46],
        life: [0.45, 0.45],
        color: OCEAN.yellow,
      });
      parts.emit("spark", cx, cy, {
        n: 12 + Math.min(fxT.streak, 6) * 2,
        speed: [90, 230],
        size: [2.5, 5],
        life: [0.35, 0.7],
        color: OCEAN.spark,
        drag: 3,
      });
      parts.emit("glint", cx, cy, {
        n: 4,
        speed: [20, 70],
        size: [2.5, 4.2],
        life: [0.4, 0.65],
        color: OCEAN.yellow,
        jitter: 20,
      });
      fx.gulp = 0.25;
      if (reduce.on) return;
      const from = toScreen(V, cx, cy),
        to = scoreTarget(stage.current.safeTop);
      flyers.add({
        img: getImage(o.asset),
        x0: from.x,
        y0: from.y,
        x1: to.x,
        y1: to.y,
        w: o.w * V.k,
        h: o.h * V.k,
        dur: 0.55,
      });
    };
    const heartFx = (o: Obj) => {
      const p = objectPose(o);
      const cx = p.x + p.w / 2,
        cy = p.y + p.h / 2;
      parts.emit("ring", cx, cy, {
        n: 1,
        speed: [0, 0],
        size: [42, 42],
        life: [0.45, 0.45],
        color: OCEAN.heart,
      });
      parts.emit("spark", cx, cy, {
        n: 14,
        speed: [80, 200],
        size: [2.5, 4.5],
        life: [0.35, 0.65],
        color: OCEAN.heart,
        drag: 3,
      });
      parts.emit("glint", cx, cy, {
        n: 4,
        speed: [20, 60],
        size: [2.5, 4],
        life: [0.4, 0.6],
        color: "#ffe27a",
        jitter: 16,
      });
      fx.joy = Math.max(fx.joy, 0.5);
    };
    const hitFx = (why: HitWhy, at: { x: number; y: number }) => {
      fx.flash = 0.45;
      if (why === "Keine Luft!") {
        fx.flashKind = "air";
        shake.hit(3);
        const m = onWhale(50, 6);
        parts.emit("bubble", m.x, m.y, {
          n: 16,
          speed: [40, 140],
          size: [2, 5],
          life: [0.6, 1.1],
          grav: -160,
          dir: -Math.PI / 2,
          spread: 1.2,
        });
        return;
      }
      fx.flashKind = "hit";
      fx.recoil = 0.35;
      const ice = why === "Autsch, Eis!";
      shake.hit(ice ? 5 : 8);
      parts.emit("debris", at.x, at.y, {
        n: 8,
        speed: [80, 200],
        size: [2.5, 5],
        life: [0.4, 0.75],
        color: ice ? OCEAN.ice : OCEAN.light,
        grav: 240,
        drag: 2,
      });
      parts.emit("spark", at.x, at.y, {
        n: 8,
        speed: [60, 180],
        size: [2, 4],
        life: [0.25, 0.45],
        color: OCEAN.hit,
      });
      parts.emit("ring", at.x, at.y, {
        n: 1,
        speed: [0, 0],
        size: [50, 50],
        life: [0.35, 0.35],
        color: "#ffffff",
      });
    };
    const breathFx = () => {
      fx.squash = 0.35;
      parts.emit("drop", WX + 15, SURF - 18, {
        n: 12,
        speed: [120, 260],
        dir: -Math.PI / 2,
        spread: 0.6,
        size: [2, 3.5],
        life: [0.5, 0.9],
        color: OCEAN.light,
        grav: 620,
        drag: 0.5,
      });
      parts.emit("ring", WX + 15, SURF + 2, {
        n: 1,
        speed: [0, 0],
        size: [60, 60],
        life: [0.6, 0.6],
        color: OCEAN.light,
      });
      parts.emit("ring", WX + 15, SURF + 6, {
        n: 1,
        speed: [0, 0],
        size: [90, 90],
        life: [0.8, 0.8],
        color: "#9ff0ff",
      });
      parts.emit("bubble", WX + 10, SURF + 30, {
        n: 10,
        speed: [30, 110],
        dir: -Math.PI / 2,
        spread: 1.4,
        size: [1.5, 4],
        life: [0.5, 0.9],
        grav: -140,
      });
      parts.emit("glint", WX + 15, SURF - 6, {
        n: 4,
        jitter: 30,
        speed: [10, 30],
        size: [2.5, 4],
        life: [0.4, 0.7],
        color: OCEAN.light,
      });
      restartClass("air-refill", 800);
    };
    const milestoneFx = () => {
      fx.joy = 1;
      const c = onWhale(0, 0);
      parts.emit("ring", c.x, c.y, {
        n: 1,
        speed: [0, 0],
        size: [70, 70],
        life: [0.6, 0.6],
        color: OCEAN.yellow,
      });
      parts.emit("spark", c.x, c.y, {
        n: 22,
        speed: [100, 260],
        size: [2.5, 5],
        life: [0.45, 0.8],
        color: OCEAN.spark,
        drag: 2.5,
      });
      parts.emit("glint", c.x, c.y, {
        n: 6,
        speed: [40, 110],
        size: [3, 4.5],
        life: [0.5, 0.8],
        color: OCEAN.yellow,
        jitter: 26,
      });
    };
    const nearMissFx = (o: Obj) => {
      fx.dodge = 0.4;
      const p = objectPose(o);
      const tail = onWhale(-50, -6);
      parts.emit("bubble", tail.x, tail.y, {
        n: 6,
        speed: [40, 120],
        dir: Math.PI,
        spread: 0.8,
        size: [1.5, 3.5],
        life: [0.4, 0.8],
        grav: -100,
      });
      parts.emit("glint", p.x + p.w, p.y + p.h / 2, {
        n: 2,
        speed: [10, 30],
        size: [2, 3],
        life: [0.3, 0.45],
        color: "#ffffff",
        jitter: 10,
      });
    };

    let navTimer = 0;
    const events = {
      collect: (o: Obj) => {
        fxT.streak = nextStreak(fxT.streak, fxT.lastCollect, s.t);
        fxT.lastCollect = s.t;
        sfx("collect", streakPitch(fxT.streak)); // Serie nur für Klang und Funken – die Punkte bleiben immer +10.
        push("+10", o.x + o.w / 2, o.y - 10);
        collectFx(o);
      },
      heart: (o: Obj) => {
        push("+1 ♥", o.x + o.w / 2, o.y - 10, undefined, "heart");
        heartFx(o);
      },
      hit: (why: HitWhy, at: { x: number; y: number }) => {
        sfx(why !== "Keine Luft!" ? "hit" : "bubbles");
        push(why, WX, s.y - 60, "bad");
        hitFx(why, at);
      },
      over: () => {
        recordScore("tauchgang", s.score);
        releaseAll();
        navTimer = window.setTimeout(
          () => navigate({ to: "/ergebnis/$spiel", params: { spiel: "tauchgang" } }),
          RESULT_DELAY_MS,
        );
      },
      breath: () => {
        sfx("breath");
        sfx("surface");
        push("Luft!", WX + 20, SURF - 90);
        breathFx();
      },
      zone: (inside: boolean) => {
        gaugeRef.current?.toggleAttribute("data-zone", inside);
        if (inside && s.air < 0.6) sfx("airZone");
      },
      nearMiss: (o: Obj) => {
        sfx("nearMiss");
        nearMissFx(o);
      },
      level: () => push("Schneller!", 195, 300),
      milestone: (pct: number) => {
        sfx("milestone");
        push(MILESTONE_TEXT(pct), 195, 340);
        milestoneFx();
      },
      airLow: () => sfx("airLow"),
    };

    /** Effekte fortschreiben (läuft nicht während der Pause – Partikel frieren mit dem Spiel ein). */
    const tickFx = (dt: number) => {
      if (!reduce.on) anim += dt;
      for (const k of ["squash", "flash", "gulp", "recoil", "dodge"] as const)
        fx[k] = Math.max(0, fx[k] - dt);
      fx.joy = Math.max(0, fx.joy - dt * 1.4);
      fx.swim += dt * (s.hold ? 10 : 5.5) * (s.over ? 0.3 : 1);
      shake.update(dt);
      parts.update(dt);
      flyers.update(dt);
      if (!started.current || s.over) return;
      fxT.trail -= dt;
      if (s.hold && fxT.trail <= 0) {
        fxT.trail = 0.07;
        const tail = onWhale(-52, -8);
        parts.emit("bubble", tail.x, tail.y, {
          n: 1,
          speed: [20, 60],
          dir: Math.PI,
          spread: 0.6,
          size: [1.5, 3.2],
          life: [0.5, 0.9],
          grav: -120,
        });
      }
      if (s.air < 0.25) {
        fxT.puff -= dt;
        if (fxT.puff <= 0) {
          fxT.puff = 0.45;
          const m = onWhale(52, 6);
          parts.emit("bubble", m.x, m.y, {
            n: 2,
            speed: [20, 50],
            dir: -Math.PI / 2,
            spread: 0.6,
            size: [1.5, 3],
            life: [0.6, 1],
            grav: -140,
          });
        }
      }
    };

    let last = performance.now();
    let raf = 0;
    let lastHud = "";
    // HUD-Herzen: Gewinne erscheinen, wenn das fliegende Herz ankommt; Verluste sofort.
    let livesShown = 3;
    let landAt = 0;

    const frame = (now: number) => {
      const rawMs = now - last;
      const dt = Math.min(0.05, Math.max(0, rawMs) / 1000);
      last = now;
      relayout();
      env.left = V.left;
      if (isPaused())
        releaseAll(); // Pause: Spielstand eingefroren, gehaltene Eingaben loslassen
      else {
        const before = s.scroll;
        if (started.current) stepGame(s, dt, holding(), env, events);
        else idle(s, dt);
        const dx = s.scroll - before;
        parts.drift(-dx); // Partikel treiben mit dem Wasser
        scene.tickDeco(dt, dx);
        tickFx(dt);
      }
      scene.render({
        s,
        sky: skyState(s.t),
        fx,
        parts,
        flyers,
        shake,
        anim,
        started: started.current,
        reduce: reduce.on,
        quality: governor.tier,
        debug,
      });
      if (governor.sample(rawMs)) relayout();
      setAirUi(s.air);
      if (s.lives > livesShown) {
        if (!landAt) landAt = now + HEART_FLIGHT_MS;
      } else landAt = 0;
      livesShown = shownLives(s.lives, livesShown, now, landAt);
      if (livesShown === s.lives) landAt = 0;
      const key = `${s.score}|${livesShown}`;
      if (key !== lastHud) {
        lastHud = key;
        setHud({ score: s.score, lives: livesShown });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const isHoldKey = (e: KeyboardEvent) => e.code === "Space" || e.code === "ArrowUp";
    const down = (e: KeyboardEvent) => {
      if (!isHoldKey(e)) return;
      e.preventDefault();
      if (s.over) return;
      keyHeld.current = true;
      press();
    };
    const up = (e: KeyboardEvent) => {
      if (isHoldKey(e)) keyHeld.current = false;
    };
    // Fenster verliert den Fokus (z. B. Alt-Tab bei gehaltener Leertaste): keyup kommt nie an → loslassen.
    const blur = () => releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(navTimer);
      window.clearTimeout(refillTimer);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      motionQuery?.removeEventListener?.("change", onMotion);
      releaseAll();
    };
  }, [navigate, pushStage, press]);

  return (
    <GameShell
      game="tauchgang"
      theme="ocean"
      stage={stage}
      score={hud.score}
      lives={hud.lives}
      toasts={toasts}
      showHint={showHint}
      hint="Gedrückt halten zum Steigen, loslassen zum Sinken. Hol in den leuchtenden Lücken zwischen den Eisschollen Luft."
      center={<AirGauge gaugeRef={gaugeRef} />}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%" }}
        className="block"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          pointers.current.add(e.pointerId);
          press();
        }}
        onPointerUp={(e) => pointers.current.delete(e.pointerId)}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onContextMenu={(e) => e.preventDefault()}
      />
    </GameShell>
  );
}
