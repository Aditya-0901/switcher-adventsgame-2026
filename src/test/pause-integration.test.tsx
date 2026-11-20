/**
 * Integration der gemeinsamen Pause in den echten Spielen: Canvas als Attrappe, Animation-Frames von Hand.
 * s.t (Spielzeit) wächst pro update() um dt – so lässt sich prüfen, dass update() pro Frame genau einmal
 * läuft (aktiv) bzw. gar nicht (pausiert), und dass Eingaben während/nach der Pause nichts auslösen.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Wie im echten Router: useNavigate liefert eine stabile Funktion (die Spielschleifen hängen davon ab).
const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: Record<string, unknown>) => ({ options: opts }),
  useNavigate: () => navigate,
  Link: ({ children, to, ...rest }: { children: ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

import { isPaused, setPaused } from "@/game/pause";
import { Route as Tauchgang } from "@/routes/spiel.tauchgang";
import { Route as Farbenlager } from "@/routes/spiel.farbenlager";
import { Route as Geschenkturm } from "@/routes/spiel.geschenkturm";
import { Route as Bescherung } from "@/routes/spiel.bescherung";

/** 2D-Kontext-Attrappe: jede Methode/Eigenschaft existiert; getImageData liefert leere Pixel. */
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

/** Ausstehende Animation-Frames wie im Browser: id → Callback, cancelAnimationFrame entfernt. */
let frames = new Map<number, FrameRequestCallback>();
let nextId = 1;
let frameT = 1000;
let now = 1000;
let hidden = false;
const FRAME = 16;
const loops = () => frames.size;
const tick = (n: number) => {
  for (let i = 0; i < n; i++) {
    frameT += FRAME;
    const cbs = [...frames.values()];
    frames = new Map();
    act(() => cbs.forEach((cb) => cb(frameT)));
  }
};
const setHidden = (h: boolean) => {
  hidden = h;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
};
const resumeByTap = () => {
  now += 500; // nach der Schutzzeit
  fireEvent.click(screen.getByRole("button", { name: /Spiel pausiert/ }));
};
const dbg = <T,>(key: string) => (window as unknown as Record<string, T>)[key]!;

beforeEach(() => {
  frames = new Map();
  frameT = 1000;
  now = 1000;
  hidden = false;
  setPaused(false);
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => fakeCtx() as CanvasRenderingContext2D,
  );
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  Element.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type GameCase = {
  name: string;
  route: { options: { component?: unknown } };
  state: () => { t: number };
  start: (canvas: HTMLCanvasElement) => void;
};
const GAMES: GameCase[] = [
  {
    name: "Tauchgang",
    route: Tauchgang as never,
    state: () => dbg<{ t: number }>("__dive"),
    start: () => {
      fireEvent.keyDown(window, { code: "Space" });
      fireEvent.keyUp(window, { code: "Space" });
    },
  },
  {
    name: "Farbenlager",
    route: Farbenlager as never,
    state: () => dbg<{ s: { t: number } }>("__fl").s,
    start: (c) => fireEvent.pointerDown(c, { clientX: 195, clientY: 400 }),
  },
  {
    name: "Geschenkturm",
    route: Geschenkturm as never,
    state: () => dbg<{ t: number }>("__gt"),
    start: (c) => fireEvent.pointerDown(c),
  },
  {
    name: "Bescherung",
    route: Bescherung as never,
    state: () => dbg<{ t: number }>("__bs"),
    start: (c) => fireEvent.pointerDown(c, { clientX: 195, clientY: 700 }),
  },
];

const mount = (g: GameCase) => {
  const Component = g.route.options.component as ComponentType;
  const r = render(<Component />);
  const canvas = r.container.querySelector("canvas")!;
  return { ...r, canvas };
};

describe.each(GAMES)("$name: Pause im Spielablauf", (g) => {
  it("update() läuft aktiv genau einmal pro Frame, pausiert nie", () => {
    const { canvas } = mount(g);
    tick(2);
    g.start(canvas);
    tick(1);

    expect(loops()).toBe(1); // genau eine Animationsschleife aktiv
    const t0 = g.state().t;
    tick(10);
    expect(g.state().t - t0).toBeCloseTo((10 * FRAME) / 1000, 6); // einmal pro Frame

    setHidden(true);
    expect(isPaused()).toBe(true);
    const tPaused = g.state().t;
    tick(10);
    setHidden(false);
    tick(10); // wieder sichtbar, aber noch nicht fortgesetzt
    expect(g.state().t).toBe(tPaused);

    resumeByTap();
    expect(isPaused()).toBe(false);
    const t1 = g.state().t;
    tick(10);
    expect(g.state().t - t1).toBeCloseTo((10 * FRAME) / 1000, 6);
  });
});

describe("Eingaben rund um die Pause", () => {
  it("Geschenkturm: Leertaste während der Pause und zum Fortsetzen lässt kein Paket fallen", () => {
    const { canvas } = mount(GAMES[2]!);
    fireEvent.pointerDown(canvas); // Start
    tick(2);
    const s = dbg<{ mode: string }>("__gt");
    setHidden(true);
    setHidden(false);
    fireEvent.keyDown(window, { code: "ArrowLeft" });
    now += 500;
    fireEvent.keyDown(window, { code: "Space" }); // setzt fort
    tick(3);
    expect(isPaused()).toBe(false);
    expect(s.mode).toBe("swing");
    fireEvent.keyDown(window, { code: "Space" }); // danach wirkt die Taste wieder normal
    tick(1);
    expect(s.mode).toBe("drop");
  });

  it("Bescherung: angefangener Wurf wird beim Pausieren verworfen", () => {
    const { canvas } = mount(GAMES[3]!);
    fireEvent.pointerDown(canvas, { clientX: 195, clientY: 700 }); // Start
    tick(2);
    const s = dbg<{ gifts: unknown[]; drag: unknown }>("__bs");
    fireEvent.pointerDown(canvas, { clientX: 195, clientY: 700 });
    fireEvent.pointerMove(canvas, { clientX: 195, clientY: 560 });
    setHidden(true);
    tick(1);
    expect(s.drag).toBeNull();
    fireEvent.pointerCancel(canvas); // Browser bricht die Berührung im Hintergrund ab
    setHidden(false);
    resumeByTap();
    fireEvent.pointerUp(canvas);
    tick(3);
    expect(s.gifts).toHaveLength(0);
  });

  it("Farbenlager: angefangener Wisch wird beim Pausieren verworfen", () => {
    const { canvas } = mount(GAMES[1]!);
    fireEvent.pointerDown(canvas, { clientX: 195, clientY: 400 }); // Start
    tick(200); // erstes Teil kommt aufs Band
    const s = dbg<{ s: { score: number; lives: number } }>("__fl").s;
    const before = { score: s.score, lives: s.lives };
    fireEvent.pointerDown(canvas, { clientX: 195, clientY: 400 });
    setHidden(true);
    tick(1);
    setHidden(false);
    resumeByTap();
    fireEvent.pointerUp(canvas, { clientX: 60, clientY: 700 }); // wäre ein Wisch nach links unten
    expect({ score: s.score, lives: s.lives }).toEqual(before);
  });
});

describe("Audio rund um die Pause", () => {
  let loopStarts = 0;
  class Param {
    value = 0;
    setTargetAtTime() {}
    setValueAtTime() {}
    cancelScheduledValues() {}
    exponentialRampToValueAtTime() {}
  }
  class AudioNodeFake {
    gain = new Param();
    frequency = new Param();
    Q = new Param();
    playbackRate = new Param();
    loop = false;
    buffer: unknown = null;
    connect<T>(n: T) {
      return n;
    }
    disconnect() {}
    start() {
      if (this.loop) loopStarts++;
    }
    stop() {}
  }
  class FakeAudioContext {
    state: "running" | "suspended" = "running";
    currentTime = 0;
    sampleRate = 48000;
    destination = new AudioNodeFake();
    createGain = () => new AudioNodeFake();
    createAnalyser = () => new AudioNodeFake();
    createOscillator = () => new AudioNodeFake();
    createBiquadFilter = () => new AudioNodeFake();
    createBufferSource = () => new AudioNodeFake();
    createBuffer = () => ({ getChannelData: () => new Float32Array(4) });
    decodeAudioData = () => Promise.resolve({});
    resume = () => {
      this.state = "running";
      return Promise.resolve();
    };
    suspend = () => {
      this.state = "suspended";
      return Promise.resolve();
    };
  }
  const flush = async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  };
  const loadSound = async () => {
    vi.resetModules();
    loopStarts = 0;
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        headers: { get: () => "audio/mpeg" },
        arrayBuffer: async () => new ArrayBuffer(8),
      })),
    );
    return import("@/game/sound");
  };
  const audioCtx = () => (window as unknown as { __audio: { ctx: FakeAudioContext } }).__audio.ctx;

  it("Fortsetzen startet laufende Musik nicht ein zweites Mal", async () => {
    const sound = await loadSound();
    sound.unlockAudio();
    sound.prepareMusic("tauchgang");
    sound.startMusic();
    await flush();
    expect(loopStarts).toBe(1);

    sound.holdAudio(true);
    expect(audioCtx().state).toBe("suspended");
    sound.unlockAudio(); // z. B. Ton-Knopf während der Pause
    await flush();
    expect(audioCtx().state).toBe("suspended");

    sound.holdAudio(false);
    sound.unlockAudio(); // genau so ruft GameShell beim Fortsetzen auf
    await flush();
    expect(audioCtx().state).toBe("running");
    expect(loopStarts).toBe(1);
  });

  it("Musik, die während der Pause fertig lädt, startet erst beim Fortsetzen – genau einmal", async () => {
    const sound = await loadSound();
    sound.unlockAudio();
    sound.prepareMusic("tauchgang");
    sound.holdAudio(true);
    sound.startMusic();
    await flush();
    expect(loopStarts).toBe(0);

    sound.holdAudio(false);
    sound.unlockAudio();
    await flush();
    expect(loopStarts).toBe(1);
  });
});
