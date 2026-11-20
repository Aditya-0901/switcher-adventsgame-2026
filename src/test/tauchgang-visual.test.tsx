/**
 * Tauchgang – visuelles Upgrade: Effekte sind reine Darstellung.
 * - Helfer (Luftzustände, Serien-Tonhöhe, Herz-Flug, Wal-Neigung) verhalten sich wie spezifiziert.
 * - Partikel verbrauchen nie den Spiel-Zufall; reduzierte Bewegung ändert den Spielablauf nicht (Replay-Vergleich).
 * - Ozean-HUD und animierte Auswertung sind opt-in: andere Spiele bleiben unverändert.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { navigate, loader, sfxCalls } = vi.hoisted(() => ({
  navigate: vi.fn(),
  loader: { slug: "tauchgang" },
  sfxCalls: [] as { name: string; pitch: number }[],
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: Record<string, unknown>) => ({
    options: opts,
    useLoaderData: () => loader,
  }),
  notFound: () => new Error("not found"),
  useNavigate: () => navigate,
  Link: ({ children, to, ...rest }: { children: ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/game/sound", async (orig) => {
  const real = await orig<typeof import("@/game/sound")>();
  return { ...real, sfx: (name: string, pitch = 1) => sfxCalls.push({ name, pitch }) };
});

import { GameShell } from "@/components/game/GameShell";
import { setPaused } from "@/game/pause";
import { recordScore } from "@/game/storage";
import {
  airBeepInterval,
  airLevel,
  COUNT_DELAY,
  COUNT_MS,
  HEART_FLIGHT_MS,
  nextStreak,
  Particles,
  shownLives,
  streakPitch,
  STREAK_WINDOW,
  tierTime,
  whaleAngle,
} from "@/game/tauchgang.fx";
import { Route as Ergebnis } from "@/routes/ergebnis.$spiel";
import { Route as Tauchgang } from "@/routes/spiel.tauchgang";

// ---------- Umgebung wie in pause-integration: Canvas-Attrappe, Frames von Hand ----------
const fakeCtx = (): unknown =>
  new Proxy(function () {}, {
    get: (_t, p) =>
      p === "getImageData"
        ? (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
          })
        : p === Symbol.toPrimitive
          ? () => 0
          : fakeCtx(),
    apply: () => fakeCtx(),
    set: () => true,
  });
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
let frames = new Map<number, FrameRequestCallback>();
let nextId = 1;
let frameT = 1000;
const FRAME = 16;
const tick = (n: number) => {
  for (let i = 0; i < n; i++) {
    frameT += FRAME;
    const cbs = [...frames.values()];
    frames = new Map();
    act(() => cbs.forEach((cb) => cb(frameT)));
  }
};
const setReducedMotion = (on: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on && query.includes("reduce"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));

type Dive = {
  t: number;
  y: number;
  vy: number;
  air: number;
  lives: number;
  score: number;
  invuln: number;
  scroll: number;
  objs: {
    kind: string;
    x: number;
    y: number;
    w: number;
    h: number;
    asset: unknown;
    vx: number;
    phase: number;
  }[];
  floes: { x: number; w: number }[];
};
const dive = () => (window as unknown as { __dive: Dive }).__dive;
const product = (s: Dive) => ({
  kind: "product",
  x: 110 - 32,
  y: s.y - 35,
  w: 64,
  h: 71,
  vx: 0,
  phase: 0,
  asset: { src: "/x.png", w: 160, h: 177, color: "#777", label: "p" },
});

/** Uhr wie im Browser beim ersten Frame: performance.now = 1000, Frames ab 1016 (kein negativer Zeitschritt). */
const resetClock = () => {
  frames = new Map();
  frameT = 1000;
  vi.spyOn(performance, "now").mockReturnValue(1000);
};

beforeEach(() => {
  resetClock();
  sfxCalls.length = 0;
  setPaused(false);
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => fakeCtx() as CanvasRenderingContext2D,
  );
  Element.prototype.setPointerCapture = () => {};
  setReducedMotion(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mountDive = () => {
  const C = (Tauchgang as unknown as { options: { component: ComponentType } }).options.component;
  const r = render(<C />);
  fireEvent.keyDown(window, { code: "Space" });
  fireEvent.keyUp(window, { code: "Space" });
  tick(1);
  return r;
};

// ---------- Helfer ----------
describe("Tauchgang-Effekte: Helfer", () => {
  it("Wal-Neigung ist dieselbe Formel wie zuvor (Kollision unverändert)", () => {
    for (const vy of [-400, -250, -100, 0, 120, 260, 500])
      expect(whaleAngle(vy)).toBe(Math.max(-0.35, Math.min(0.35, vy / 700)));
  });

  it("Luftzustände: ok ≥ 50 %, knapp < 50 %, kritisch < 25 % (wie der Warnton)", () => {
    expect([1, 0.5, 0.49, 0.25, 0.24, 0].map(airLevel)).toEqual([
      "ok",
      "ok",
      "mid",
      "mid",
      "low",
      "low",
    ]);
    expect(airBeepInterval(0.2)).toBeGreaterThan(airBeepInterval(0.1));
  });

  it("Sammel-Serie: steigt in Dur bis zur Oktave, Pause > 2.5 s beginnt neu", () => {
    expect(streakPitch(1)).toBe(1);
    expect(streakPitch(2)).toBeGreaterThan(streakPitch(1));
    expect(streakPitch(8)).toBeCloseTo(2, 6);
    expect(streakPitch(30)).toBeCloseTo(2, 6); // gedeckelt
    expect(nextStreak(3, 10, 10 + STREAK_WINDOW)).toBe(4);
    expect(nextStreak(3, 10, 10 + STREAK_WINDOW + 0.01)).toBe(1);
  });

  it("HUD-Herzen: Gewinn erst bei Ankunft des fliegenden Herzens, Verlust sofort", () => {
    expect(shownLives(3, 2, 1000, 1000 + HEART_FLIGHT_MS)).toBe(2);
    expect(shownLives(3, 2, 1000 + HEART_FLIGHT_MS, 1000 + HEART_FLIGHT_MS)).toBe(3);
    expect(shownLives(1, 2, 0, 9999)).toBe(1);
  });

  it("Partikel: Obergrenze, Ablauf und nie Math.random (Spiel-Zufall bleibt unberührt)", () => {
    const rand = vi.spyOn(Math, "random");
    const p = new Particles(20);
    p.emit("spark", 0, 0, { n: 50 });
    expect(p.live.length).toBe(20);
    p.update(5);
    expect(p.live.length).toBe(0);
    p.density = 0.4;
    p.emit("bubble", 0, 0, { n: 10 });
    expect(p.live.length).toBe(4);
    expect(rand).not.toHaveBeenCalled();
  });
});

// ---------- Spiel ----------
describe("Tauchgang: Effekte ändern den Spielablauf nicht", () => {
  /** Deterministischer Lauf: Math.random als festes LCG, gleiche Eingaben. */
  const replay = (reduced: boolean) => {
    resetClock();
    setReducedMotion(reduced);
    let seed = 12345;
    let calls = 0;
    vi.spyOn(Math, "random").mockImplementation(() => {
      calls++;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    const r = mountDive();
    for (let i = 0; i < 900; i++) {
      const s = dive();
      s.lives = 3; // bis zum Ende spielen
      fireEvent[s.y > 470 || s.air < 0.4 ? "keyDown" : "keyUp"](window, { code: "Space" });
      tick(1);
    }
    const s = dive();
    const state = JSON.stringify({
      t: s.t,
      y: s.y,
      vy: s.vy,
      air: s.air,
      score: s.score,
      scroll: s.scroll,
      invuln: s.invuln,
      objs: s.objs.map((o) => [o.kind, o.x, o.y, o.w, o.h, o.vx, o.phase]),
      floes: s.floes.map((f) => [f.x, f.w]),
    });
    r.unmount();
    vi.restoreAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => fakeCtx() as CanvasRenderingContext2D,
    );
    return { state, calls };
  };

  it("gleicher Zustand und gleiche Zufallsfolge mit und ohne reduzierte Bewegung", () => {
    const full = replay(false);
    const reduced = replay(true);
    expect(full.calls).toBeGreaterThan(10);
    expect(JSON.parse(full.state).score).toBeGreaterThan(0); // Sammel-Effekte sind im Lauf tatsächlich ausgelöst worden
    expect(reduced.calls).toBe(full.calls);
    expect(reduced.state).toBe(full.state);
    // Zwei volle Läufe à 900 Frames durch Komponente und Renderer (Canvas-Attrappe): eigene Zeitgrenze statt 5 s.
  }, 20_000);
});

describe("Tauchgang: Sammeln, Herzen, Luftanzeige", () => {
  it("Produkt: immer +10 Punkte; schnelle Serie erhöht nur die Tonhöhe", () => {
    // Feste Zufallsfolge (gleiches LCG wie der Wiedergabe-Test oben; 17.11.2026 vom Auftraggeber freigegeben): mit echtem
    // Zufall erreicht in ≈ 3 % der Läufe ein zufällig erzeugtes Produkt während der Wartezeit den Wal (+10) – der Test war
    // dann ohne Spielfehler rot. Prüfungen unverändert.
    let seed = 12345;
    vi.spyOn(Math, "random").mockImplementation(() => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    const { container } = mountDive();
    const s = dive();
    s.objs.push(product(s));
    tick(1);
    expect(s.score).toBe(10);
    // Der echte Stand steht sofort im aria-label; die sichtbare Zahl zählt in ≈ 0.4 s hoch.
    expect(container.querySelector("[data-score]")?.getAttribute("aria-label")).toBe("10 Punkte");
    tick(30);
    expect(container.querySelector(".hud-score-num")?.textContent).toBe("10");
    s.objs.push(product(s));
    tick(1); // ~0.5 s nach dem ersten
    s.objs.push(product(s));
    tick(1);
    expect(s.score).toBe(30);
    const pitches = sfxCalls.filter((c) => c.name === "collect").map((c) => c.pitch);
    expect(pitches.length).toBe(3);
    expect(pitches[1]!).toBeGreaterThan(pitches[0]!);
    expect(pitches[2]!).toBeGreaterThanOrEqual(pitches[1]!);
    tick(Math.ceil((STREAK_WINDOW + 0.2) / (FRAME / 1000)));
    s.objs.push(product(s));
    tick(1);
    expect(s.score).toBe(40);
    expect(sfxCalls.filter((c) => c.name === "collect").at(-1)!.pitch).toBe(1); // Serie neu
  });

  it("Herz: Leben sofort im Spiel, im HUD erst nach dem Flug; Flug-Element vorhanden", () => {
    const { container } = mountDive();
    const s = dive();
    // Ozean-HUD: jeder Herz-Platz meldet seinen Zustand (die Bruchstücke eines verlorenen Herzens zählen nicht).
    const fullHearts = () =>
      container.querySelectorAll('.hud-hearts .ocean-hearts > [data-heart="full"]').length;
    s.lives = 2;
    s.invuln = 9;
    tick(2);
    expect(fullHearts()).toBe(2);
    s.objs.push({ ...product(s), kind: "heart", w: 60, h: 60 });
    tick(1);
    expect(s.lives).toBe(3);
    expect(fullHearts()).toBe(2); // Herz fliegt noch
    expect(container.querySelector("[data-heart-flight].heart-flight-from")).not.toBeNull();
    tick(Math.ceil(HEART_FLIGHT_MS / FRAME) + 1);
    expect(fullHearts()).toBe(3);
  });

  it("Luftanzeige folgt der Luft direkt im DOM (Füllstand, Zustand, Wert)", () => {
    const { container } = mountDive();
    const gauge = container.querySelector<HTMLElement>("[data-air]")!;
    const s = dive();
    s.air = 0.4;
    tick(1);
    expect(gauge.getAttribute("data-level")).toBe("mid");
    expect(Number(gauge.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(40);
    expect(gauge.querySelector<HTMLElement>(".air-fill")!.style.transform).toMatch(
      /^scaleX\(0\.(39|4)/,
    );
    s.air = 0.2;
    tick(1);
    expect(gauge.getAttribute("data-level")).toBe("low");
  });
});

// ---------- Opt-in: andere Spiele unverändert ----------
describe("Ozean-HUD ist opt-in", () => {
  const shell = (theme?: "ocean", game = "tauchgang") => (
    <GameShell
      game={game}
      {...(theme ? { theme } : {})}
      score={10}
      lives={3}
      hint=""
      showHint={false}
      toasts={[]}
    >
      <div />
    </GameShell>
  );
  it("ohne Thema: bisheriges HUD (Text «10 Pkt.» in einem Element, keine Ozean-Klasse)", () => {
    for (const game of ["farbenlager", "geschenkturm", "bescherung", "tauchgang"]) {
      const { container, unmount } = render(shell(undefined, game));
      expect(container.querySelector(".hud-ocean")).toBeNull();
      expect(screen.getByText("10 Pkt.")).toBeTruthy();
      unmount();
    }
  });
  it("mit theme=ocean: Ozean-Klasse und grosse Zahl", () => {
    const { container } = render(shell("ocean"));
    expect(container.querySelector("[data-hud].hud-ocean")).not.toBeNull();
    expect(container.querySelector(".hud-score-num")?.textContent).toBe("10");
    expect(screen.getByLabelText("10 Punkte")).toBeTruthy();
  });
});

describe("Ergebnis: animierte Darstellung nur für Tauchgang", () => {
  const Result = (Ergebnis as unknown as { options: { component: ComponentType } }).options
    .component;

  it("Tauchgang: Meilensteine nach Punktzahl, nächste Stufe markiert, gleiche Texte", () => {
    loader.slug = "tauchgang";
    recordScore("tauchgang", 230);
    const { container } = render(<Result />);
    expect(container.querySelector("[data-result-hero].result-ocean")).not.toBeNull();
    const nodes = [...container.querySelectorAll<HTMLElement>("[data-voucher-track] .vt-node")];
    expect(nodes.map((n) => n.dataset["tier"])).toEqual(["5", "10", "20", "30"]);
    expect(
      nodes.filter((n) => n.hasAttribute("data-reached")).map((n) => n.dataset["tier"]),
    ).toEqual(["5", "10"]);
    expect(nodes.find((n) => n.hasAttribute("data-next"))?.dataset["tier"]).toBe("20");
    expect(screen.getByText("Noch 50 Punkte bis 20 %.")).toBeTruthy();
    expect(screen.getByText("10 % gesichert ✓")).toBeTruthy();
    expect(screen.getByLabelText("230 Punkte")).toBeTruthy();
  });

  it("andere Spiele: bisherige Darstellung ohne neue Elemente", () => {
    // Farbenlager (15.11.), Geschenkturm (16.11.) und Bescherung (16.11.) haben eigene Ergebnisse
    // (farbenlager-/geschenkturm-/bescherung-result.test.tsx); die frühere gemeinsame Darstellung entfällt.
    // Die Ozean-Darstellung bleibt dem Tauchgang vorbehalten – auch die eigenen Ergebnisse der anderen Spiele nutzen sie nicht.
    for (const slug of ["farbenlager", "geschenkturm", "bescherung"]) {
      loader.slug = slug;
      const own = render(<Result />);
      expect(
        own.container.querySelector(".result-ocean, .tr-hero, .tr-wave, .result-bubble"),
      ).toBeNull();
      own.unmount();
    }
  });

  it("Meilenstein-Zeitpunkte: gestaffelt bis zum Ende der Zählung", () => {
    expect(tierTime(230, 230, 420)).toBe(COUNT_DELAY + COUNT_MS);
    expect(tierTime(130, 230, 420)).toBeLessThan(tierTime(200, 230, 420));
    expect(tierTime(130, 230, 420)).toBeGreaterThan(COUNT_DELAY);
  });
});
