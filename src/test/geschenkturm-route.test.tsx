/**
 * Geschenkturm-Route: kein Zustand zwischen Runden, Ergebnis erst nach der Abschluss-Sequenz.
 * Canvas als Attrappe, Animation-Frames von Hand (wie pause-integration.test.tsx).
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
import type { State, World } from "@/game/geschenkturm.core";
import { Route } from "@/routes/spiel.geschenkturm";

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
type Dbg = State & { world: World; seed: number };
const gt = () => (window as unknown as { __gt: Dbg }).__gt;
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
});

describe("Geschenkturm-Route", () => {
  it("jede Runde hat eine eigene Welt: keine Laufkatzen-Verschiebung, Punkte oder Zeit aus der Vorrunde", () => {
    const a = mount();
    fireEvent.pointerDown(a.canvas); // Start
    tick(2);
    const first = gt();
    first.delivery = 5; // Laufkatze ±40 px
    first.score = 999;
    tick(70);
    expect(Math.abs(first.world.anchor.x - first.world.anchorHome.x)).toBeGreaterThan(5);
    a.unmount();

    const b = mount();
    tick(2);
    const second = gt();
    expect(second).not.toBe(first);
    expect(second.world).not.toBe(first.world);
    expect(second.world.anchor.x).toBe(second.world.anchorHome.x);
    expect(second.score).toBe(0);
    expect(second.delivery).toBe(1);
    expect(second.t).toBeLessThan(0.1);
    b.unmount();
  });

  it("letztes Herz: Ergebnis erst, wenn alle Pakete im Wasser sind (nicht schon beim Einsturz)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const a = mount();
    fireEvent.pointerDown(a.canvas);
    tick(2);
    const s = gt();
    s.lives = 1;
    const c = (s.world.back.l + s.world.back.r) / 2;
    s.tower = [0, 25, 50].map((dx) => ({ cx: c + dx, w: 90 })); // instabil → kippt im nächsten Bild
    tick(1);
    expect(s.over).toBe(true);
    expect(s.mode).toBe("topple");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(navigate).not.toHaveBeenCalled(); // Sequenz läuft noch (keine Bilder → keine Zeit vergangen)
    tick(30);
    expect(s.mode).toBe("topple");
    tick(400);
    expect(s.mode).not.toBe("topple");
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({
      to: "/ergebnis/$spiel",
      params: { spiel: "geschenkturm" },
    });
    a.unmount();
  });
});
