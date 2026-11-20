import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GameShell, Hearts, type Toast } from "@/components/game/GameShell";
import { isPaused, setPaused } from "@/game/pause";

// Link braucht sonst einen Router; für die Shell genügt ein einfacher Anker.
vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to, ...rest }: { children: ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let hidden = false;
const setHidden = (h: boolean) => {
  hidden = h;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
};
let now = 1000;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  hidden = false;
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  setPaused(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type ShellOverrides = { score?: number; lives?: number; showHint?: boolean; toasts?: Toast[] };
const shell = (o: ShellOverrides = {}) => (
  <GameShell
    game="tauchgang"
    score={o.score ?? 0}
    lives={o.lives ?? 3}
    hint="Hinweis"
    showHint={o.showHint ?? false}
    toasts={o.toasts ?? []}
  >
    <div data-testid="game" />
  </GameShell>
);

describe("Hearts", () => {
  it("animiert das verlorene und das gewonnene Herz", () => {
    const { container, rerender } = render(<Hearts lives={3} />);
    const slots = () => Array.from(container.querySelectorAll("div > span"));
    expect(slots().some((s) => s.className.includes("heart-"))).toBe(false);

    rerender(<Hearts lives={2} />);
    expect(slots()[2]!.className).toContain("heart-lost");
    expect(slots()[2]!.querySelector(".heart-shard")).not.toBeNull();
    expect(slots()[0]!.className).not.toContain("heart-lost");

    rerender(<Hearts lives={3} />);
    expect(slots()[2]!.className).toContain("heart-gain");
    expect(container.querySelector(".heart-shard")).toBeNull();
  });
});

describe("GameShell", () => {
  it("Punkte pulsieren nur beim Anstieg", () => {
    const { rerender } = render(shell({ score: 0 }));
    expect(screen.getByText("0 Pkt.").className).not.toContain("score-bump");
    rerender(shell({ score: 10 }));
    expect(screen.getByText("10 Pkt.").className).toContain("score-bump");
  });

  it("Fehler-Meldungen sind rot, Erfolge bleiben gelb", () => {
    render(
      shell({
        toasts: [
          { id: 1, text: "Hai!", x: 195, y: 300, tone: "bad" },
          { id: 2, text: "+10", x: 195, y: 400 },
        ],
      }),
    );
    expect(screen.getByText("Hai!").className).toContain("toast-bad");
    expect(screen.getByText("+10").className).toContain("toast-pill");
    expect(screen.getByText("+10").className).not.toContain("toast-bad");
  });

  it("zeigt «Spiel vorbei» erst bei 0 Herzen", () => {
    const { rerender } = render(shell({ lives: 1, score: 120 }));
    expect(screen.queryByText("Spiel vorbei")).toBeNull();
    rerender(shell({ lives: 0, score: 120 }));
    expect(screen.getByText("Spiel vorbei")).toBeTruthy();
    expect(screen.getAllByText("120 Pkt.").length).toBeGreaterThan(0);
  });

  it("pausiert beim Verdecken und setzt erst nach Tipp fort", () => {
    render(shell());
    setHidden(true);
    expect(isPaused()).toBe(true);
    setHidden(false);
    // Wieder sichtbar: bleibt pausiert, bis getippt wird.
    expect(isPaused()).toBe(true);
    const overlay = screen.getByRole("button", { name: /Spiel pausiert/ });

    fireEvent.click(overlay); // direkt nach dem Zurückkehren: ignoriert
    expect(isPaused()).toBe(true);

    now += 500;
    fireEvent.click(overlay);
    expect(isPaused()).toBe(false);
    expect(screen.queryByRole("button", { name: /Spiel pausiert/ })).toBeNull();
  });

  it("Tasten erreichen das Spiel während der Pause nicht; Leertaste setzt fort", () => {
    const gameKey = vi.fn();
    window.addEventListener("keydown", gameKey);
    render(shell());
    setHidden(true);
    setHidden(false);
    now += 500;

    fireEvent.keyDown(window, { code: "ArrowLeft" });
    expect(gameKey).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { code: "Space" });
    expect(gameKey).not.toHaveBeenCalled(); // der Fortsetzen-Tastendruck geht nicht ins Spiel
    expect(isPaused()).toBe(false);

    fireEvent.keyDown(window, { code: "Space" });
    expect(gameKey).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", gameKey);
  });

  it("pausiert nicht vor dem Start und nicht nach Spielende", () => {
    const { rerender } = render(shell({ showHint: true }));
    setHidden(true);
    expect(isPaused()).toBe(false);
    setHidden(false);

    rerender(shell({ lives: 0 }));
    setHidden(true);
    expect(isPaused()).toBe(false);
    expect(screen.queryByText("Pausiert")).toBeNull();
  });

  it("Verlassen während der Pause gibt den Pausenzustand frei", () => {
    const { unmount } = render(shell());
    setHidden(true);
    expect(isPaused()).toBe(true);
    unmount();
    expect(isPaused()).toBe(false);
  });
});
