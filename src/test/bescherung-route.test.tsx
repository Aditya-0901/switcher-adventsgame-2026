/**
 * Bescherung-Route: neue Runde je Besuch, Ergebnis genau einmal gespeichert, kein Sprung zum Ergebnis nach dem
 * Verlassen, Zielhilfe/Würfe über den Spielkern. Canvas als Attrappe, Animation-Frames von Hand.
 */
import { act, fireEvent, render } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { setPaused } from "@/game/pause";
import type { BState } from "@/game/bescherung.core";
import * as storage from "@/game/storage";
import { Route } from "@/routes/spiel.bescherung";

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
const bs = () => (window as unknown as { __bs: BState }).__bs;
const mount = () => {
  const Component = Route.options.component as ComponentType;
  const r = render(<Component />);
  return { ...r, canvas: r.container.querySelector("canvas")! };
};

beforeEach(() => {
  frames = new Map();
  frameT = 1000;
  navigate.mockClear();
  setPaused(false);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.spyOn(performance, "now").mockImplementation(() => 1000);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => fakeCtx() as CanvasRenderingContext2D,
  );
  Element.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as unknown as { __bsSeed?: number }).__bsSeed;
});

/** Runde sofort beenden lassen: letztes Herz, Haus läuft nach 20 s leer durch. */
const loseLastHeart = (canvas: HTMLCanvasElement) => {
  fireEvent.pointerDown(canvas, { clientX: 195, clientY: 700 }); // Start
  const s = bs();
  s.t = 30;
  s.lives = 1;
  s.houses[0]!.x = -300; // schon links draussen, nicht beliefert
  tick(2);
  return s;
};

describe("Bescherung-Route", () => {
  it("jede Runde ist neu (eigener Spielzustand, eigener Startwert)", () => {
    const a = mount();
    const s1 = bs();
    a.unmount();
    const b = mount();
    expect(bs()).not.toBe(s1);
    expect(bs().score).toBe(0);
    expect(bs().started).toBe(false);
    b.unmount();
  });

  it("Rundenende: Punkte genau einmal gespeichert, nach 0.9 s zum Ergebnis", () => {
    const rec = vi.spyOn(storage, "recordScore");
    const { canvas, unmount } = mount();
    const s = loseLastHeart(canvas);
    expect(s.over).toBe(true);
    tick(10);
    expect(rec).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(900));
    expect(navigate).toHaveBeenCalledWith({
      to: "/ergebnis/$spiel",
      params: { spiel: "bescherung" },
    });
    unmount();
  });

  it("Spiel verlassen während der 0.9 s: kein Sprung zum Ergebnis, keine verspäteten Meldungen", () => {
    const { canvas, unmount } = mount();
    loseLastHeart(canvas);
    unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(navigate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("Wisch nach oben wirft ein Geschenk über den Spielkern; Startwert im Entwicklungsmodus reproduzierbar", () => {
    (window as unknown as { __bsSeed?: number }).__bsSeed = 4242;
    const { canvas, unmount } = mount();
    expect(bs().seed).toBe(4242);
    fireEvent.pointerDown(canvas, { clientX: 195, clientY: 700 }); // Start
    tick(1);
    // jsdom misst die Canvas mit Breite 0 → Eingabe direkt in logischen Bühnen-Koordinaten
    const input = (
      window as unknown as {
        __bsGeo: {
          input: {
            current: {
              down: (x: number, y: number) => void;
              move: (x: number, y: number) => void;
              up: () => void;
            };
          };
        };
      }
    ).__bsGeo.input.current;
    input.down(195, 700);
    input.move(200, 560);
    input.up();
    expect(bs().gifts).toHaveLength(1);
    expect(bs().throws).toBe(1);
    unmount();
  });
});

describe("Bescherung-Route: Ziehen und Loslassen, Tastatur", () => {
  type Inp = {
    down: (x: number, y: number, id?: number) => void;
    move: (x: number, y: number, id?: number) => void;
    up: (id?: number) => void;
    cancel: () => void;
  };
  const inp = () =>
    (window as unknown as { __bsGeo: { input: { current: Inp } } }).__bsGeo.input.current;
  const started = () => {
    const r = mount();
    act(() => inp().down(195, 700)); // erster Tipp startet nur
    tick(1);
    expect(bs().started).toBe(true);
    expect(bs().gifts).toHaveLength(0);
    return r;
  };

  it("Tippen wirft nie; zu kurzer, seitlicher oder nach unten gerichteter Zug wirft nicht", () => {
    const { unmount } = started();
    for (const [dx, dy] of [
      [0, 0],
      [5, -10],
      [120, 0],
      [0, 120],
    ] as const) {
      act(() => {
        inp().down(195, 700, 1);
        inp().move(195 + dx, 700 + dy, 1);
        inp().up(1);
      });
    }
    expect(bs().gifts).toHaveLength(0);
    expect(bs().throws).toBe(0);
    unmount();
  });

  it("langer Zug wirft weiter und höher als kurzer; Vorschau-Zug endet mit dem Loslassen", () => {
    const { unmount } = started();
    act(() => {
      inp().down(195, 700, 1);
      inp().move(180, 600, 1);
    });
    expect(bs().drag).not.toBeNull();
    act(() => inp().up(1));
    expect(bs().drag).toBeNull();
    act(() => {
      inp().down(195, 700, 2);
      inp().move(165, 500, 2);
      inp().up(2);
    });
    const [short, long] = bs().gifts;
    expect(Math.hypot(long!.vx, long!.vy)).toBeGreaterThan(Math.hypot(short!.vx, short!.vy));
    unmount();
  });

  it("zweiter Finger während eines Zugs wird ignoriert; Abbruch durch den Browser wirft nicht", () => {
    const { unmount } = started();
    act(() => {
      inp().down(195, 700, 1);
      inp().move(180, 580, 1);
      inp().down(300, 700, 2); // zweiter Finger
      inp().move(300, 500, 2);
      inp().up(2);
    });
    expect(bs().gifts).toHaveLength(0);
    act(() => inp().cancel());
    act(() => inp().up(1));
    expect(bs().gifts).toHaveLength(0);
    unmount();
  });

  it("Tastatur: erste Taste startet, Pfeile zielen, Leertaste/Enter werfen; gehaltene Taste wirft nicht doppelt", () => {
    const { unmount } = mount();
    fireEvent.keyDown(window, { code: "Space" }); // Start
    expect(bs().started).toBe(true);
    expect(bs().throws).toBe(0);
    fireEvent.keyDown(window, { code: "ArrowLeft" });
    fireEvent.keyDown(window, { code: "ArrowUp" });
    fireEvent.keyDown(window, { code: "Space" });
    expect(bs().throws).toBe(1);
    expect(bs().gifts[0]!.vx).toBeLessThan(0); // nach hinten
    fireEvent.keyDown(window, { code: "Enter" });
    expect(bs().throws).toBe(2);
    fireEvent.keyDown(window, { code: "Space", repeat: true });
    expect(bs().throws).toBe(2);
    unmount();
  });
});
