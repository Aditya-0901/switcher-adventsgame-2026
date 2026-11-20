/**
 * Seitenübersetzung (Chrome/Google Translate): Der Übersetzer ersetzt Textknoten durch <font><font>…</font></font>.
 * React darf danach nie ein Element vor einem solchen (nicht mehr vorhandenen) Textknoten einfügen – sonst
 * «NotFoundError: insertBefore» und die Fehlerseite «This page didn't load» (16.11.2026 beim Spieltest aufgetreten).
 * Geprüft: Bescherung-HUD (Serie ab 3), der Kopieren-Knopf aller vier Ergebnisseiten und die Herzserie im gemeinsamen
 * GameShell-HUD (Zähler «♥ n/Ziel» muss nach der Übersetzung weiter den echten Wert zeigen) sowie die Farbenlager-
 * Serienanzeige («n in Folge», «×n»), die zwischen den Multiplikator-Stufen an Ort und Stelle aktualisiert wird.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loader, navigate } = vi.hoisted(() => ({
  loader: { slug: "bescherung" },
  navigate: vi.fn(),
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
  return { ...real, sfx: () => {}, unlockAudio: () => {} };
});

import { GameShell } from "@/components/game/GameShell";
import { setPaused } from "@/game/pause";
import type { BState } from "@/game/bescherung.core";
import { recordScore } from "@/game/storage";
import { Route as Spiel } from "@/routes/spiel.bescherung";
import { Route as Farbenlager } from "@/routes/spiel.farbenlager";
import { Route as Geschenkturm } from "@/routes/spiel.geschenkturm";
import { Route as Ergebnis } from "@/routes/ergebnis.$spiel";

/** Wie Google Translate: jeden sichtbaren Textknoten durch <font><font>Text</font></font> ersetzen. */
function translate(root: ParentNode) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (w.nextNode()) {
    const t = w.currentNode as Text;
    if (t.textContent?.trim() && !t.parentElement?.closest("script,style,font")) nodes.push(t);
  }
  for (const t of nodes) {
    const f1 = document.createElement("font"),
      f2 = document.createElement("font");
    f2.textContent = t.textContent;
    f1.appendChild(f2);
    t.replaceWith(f1);
  }
  return nodes.length;
}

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
let frames = new Map<number, FrameRequestCallback>();
let nextId = 1;
let frameT = 1000;
const tick = (n: number) => {
  for (let i = 0; i < n; i++) {
    frameT += 16;
    const cbs = [...frames.values()];
    frames = new Map();
    act(() => cbs.forEach((cb) => cb(frameT)));
  }
};

beforeEach(() => {
  localStorage.clear();
  frames = new Map();
  setPaused(false);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "requestAnimationFrame",
    (cb: FrameRequestCallback) => (frames.set(nextId, cb), nextId++),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => fakeCtx() as CanvasRenderingContext2D,
  );
  Element.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Bescherung-HUD auf einer übersetzten Seite", () => {
  it("Serie 2 → 3 → 4 → 9: kein Absturz, Schild erscheint ab 3 und bleibt im Dokument", () => {
    const Component = Spiel.options.component as ComponentType;
    const { container, unmount } = render(<Component />);
    const s = (window as unknown as { __bs: BState }).__bs;
    act(() =>
      (
        window as unknown as {
          __bsGeo: { input: { current: { down: (x: number, y: number) => void } } };
        }
      ).__bsGeo.input.current.down(195, 700),
    );
    tick(2);
    const badge = () => container.querySelector<HTMLElement>(".bs-streak")!;
    expect(translate(container)).toBeGreaterThan(5); // HUD-Texte übersetzt
    for (const streak of [2, 3, 4, 9]) {
      translate(container); // neu erschienene Texte ebenfalls
      s.streak = streak;
      s.delivered = streak;
      expect(() => tick(2)).not.toThrow();
      expect(badge()).not.toBeNull();
      expect(badge().hidden).toBe(streak < 3);
    }
    unmount();
  });
});

describe("Ergebnis: Kopieren-Knopf auf einer übersetzten Seite (alle vier Spiele)", () => {
  const Result = (Ergebnis as unknown as { options: { component: ComponentType } }).options
    .component;
  const SCORES = { tauchgang: 210, farbenlager: 950, geschenkturm: 800, bescherung: 560 } as const;
  for (const [slug, score] of Object.entries(SCORES)) {
    it(`${slug}: Einlösen und zweimal Kopieren ohne Absturz; ohne Übersetzung wechselt die Beschriftung`, () => {
      loader.slug = slug;
      recordScore(slug as keyof typeof SCORES, score);
      // übersetzt
      const a = render(<Result />);
      translate(a.container);
      fireEvent.click(screen.getByRole("button", { name: /einlösen/i }));
      translate(a.container);
      const copy = () =>
        screen.getAllByRole("button").find((b) => /Kopier/.test(b.textContent ?? ""))!;
      expect(() => fireEvent.click(copy())).not.toThrow();
      expect(() => fireEvent.click(copy())).not.toThrow();
      expect(a.container.textContent).toMatch(/WAL\d-\d+/);
      a.unmount();
      // nicht übersetzt: «Kopieren» → «Kopiert»
      const b = render(<Result />);
      expect(copy().textContent).toContain("Kopieren");
      fireEvent.click(copy());
      expect(copy().textContent).toContain("Kopiert");
      b.unmount();
    });
  }
});

describe("Herzserie im gemeinsamen HUD auf einer übersetzten Seite", () => {
  const shell = (
    theme: "warehouse" | "sleigh" | "workshop",
    game: string,
    count: number,
    target: number,
  ) => (
    <GameShell
      game={game}
      theme={theme}
      score={10}
      lives={3}
      hint=""
      showHint={false}
      toasts={[]}
      heartProgress={{ count, target }}
    >
      <div />
    </GameShell>
  );
  const counter = (c: HTMLElement) => c.querySelector<HTMLElement>("[aria-label^=Herzserie]")!;
  /** sichtbarer Wert: Text «n/Ziel» bzw. leuchtende Sterne */
  const shown = (c: HTMLElement) => {
    const stars = counter(c).querySelectorAll(".hud-star");
    return stars.length
      ? `${counter(c).querySelectorAll(".hud-star.is-on").length}/${stars.length}`
      : counter(c).textContent!.replace("♥", "").replace(/\s+/g, " ").trim();
  };
  for (const [theme, game, target] of [
    ["warehouse", "farbenlager", 10],
    ["sleigh", "bescherung", 8],
    ["workshop", "geschenkturm", 4],
  ] as const) {
    it(`${game}: Zähler 0 → 1 → Mitte → Ziel−1 → 0 (nach dem Herz) bleibt nach der Übersetzung aktuell`, () => {
      const { container, rerender, unmount } = render(shell(theme, game, 0, target));
      expect(shown(container)).toBe(`0/${target}`);
      for (const count of [1, Math.floor(target / 2), target - 1, 0]) {
        translate(container);
        expect(() => rerender(shell(theme, game, count, target))).not.toThrow();
        expect(shown(container)).toBe(`${count}/${target}`);
        expect(counter(container).getAttribute("aria-label")).toBe(
          `Herzserie ${count} von ${target}`,
        );
      }
      unmount();
    });
  }

  it("Bescherung im Spiel: Serie 0, 1, 4, 7, 8 (Herz zurück), 9 – angezeigter Zähler stimmt auch übersetzt", () => {
    const Component = Spiel.options.component as ComponentType;
    const { container, unmount } = render(<Component />);
    const s = (window as unknown as { __bs: BState }).__bs;
    act(() =>
      (
        window as unknown as {
          __bsGeo: { input: { current: { down: (x: number, y: number) => void } } };
        }
      ).__bsGeo.input.current.down(195, 700),
    );
    tick(2);
    for (const streak of [0, 1, 4, 7, 8, 9]) {
      translate(container);
      s.streak = streak;
      s.score = 10 * (streak + 1); // HUD-Aktualisierung erzwingen
      tick(2);
      expect(shown(container)).toBe(`${streak % 8}/8`);
    }
    unmount();
  });
});

describe("Farbenlager-Serienanzeige auf einer übersetzten Seite", () => {
  it("«n in Folge» und «×n» bleiben aktuell, auch wenn die Anzeige nicht neu aufgebaut wird (Serie 1 … 12)", () => {
    const C = (Farbenlager as unknown as { options: { component: ComponentType } }).options
      .component;
    const { container, unmount } = render(<C />);
    fireEvent.pointerDown(container.querySelector("canvas")!, { clientX: 195, clientY: 400 }); // Start
    tick(2);
    const fl = (
      window as unknown as { __fl: { s: { streak: number; lives: number; score: number } } }
    ).__fl.s;
    const count = () => container.querySelector(".wh-streak-count")!.textContent;
    const mult = () => container.querySelector(".wh-mult")!.textContent;
    const real = () => container.querySelector(".wh-streak")!.getAttribute("aria-label")!;
    expect(translate(container)).toBeGreaterThan(5);
    for (const streak of [1, 2, 4, 5, 6, 9, 10, 12]) {
      fl.streak = streak; // ohne Puls: dieselbe Aktualisierung an Ort und Stelle wie zwischen den Stufen im Spiel
      fl.lives = 3;
      expect(() => tick(2)).not.toThrow();
      expect(count()).toBe(`${streak} in Folge`);
      expect(real()).toContain(`${streak} in Folge`);
      expect(real()).toContain(`Punkte ${mult()}`);
      translate(container);
    }
    unmount();
  });
});

describe("Geschenkturm-Lieferung und Bescherung-Wind auf einer übersetzten Seite", () => {
  it("Geschenkturm: «Lieferung 1 → 2 → 3» bleibt nach der Übersetzung aktuell", () => {
    const C = (Geschenkturm as unknown as { options: { component: ComponentType } }).options
      .component;
    const { container, unmount } = render(<C />);
    fireEvent.pointerDown(container.querySelector("canvas")!); // Start
    tick(2);
    const gt = (window as unknown as { __gt: { delivery: number; lives: number; score: number } })
      .__gt;
    const title = () => container.querySelector(".gt-center-title")!.textContent;
    expect(title()).toBe("Lieferung 1");
    expect(translate(container)).toBeGreaterThan(5);
    for (const d of [2, 3]) {
      gt.delivery = d;
      gt.lives = 3;
      expect(() => tick(2)).not.toThrow();
      expect(title()).toBe(`Lieferung ${d}`);
      translate(container);
    }
    unmount();
  });

  it("Bescherung: Windpfeil → ← → ← wechselt auch nach der Übersetzung (Wind ohne Pause dazwischen, wie im Spiel)", () => {
    const Component = Spiel.options.component as ComponentType;
    const { container, unmount } = render(<Component />);
    const s = (window as unknown as { __bs: BState }).__bs;
    act(() =>
      (
        window as unknown as {
          __bsGeo: { input: { current: { down: (x: number, y: number) => void } } };
        }
      ).__bsGeo.input.current.down(195, 700),
    );
    tick(2);
    const badge = () =>
      container.querySelector("[data-badge]")?.textContent?.replace(/\s+/g, " ").trim();
    s.t = 61;
    s.nextWind = s.nextGull = 1e9;
    s.wind = 30;
    tick(2);
    expect(badge()).toBe("Wind →");
    for (const w of [-30, 30, -30]) {
      translate(container);
      s.wind = w;
      s.lives = 3;
      expect(() => tick(2)).not.toThrow();
      expect(badge()).toBe(w < 0 ? "Wind ←" : "Wind →");
    }
    unmount();
  });
});
