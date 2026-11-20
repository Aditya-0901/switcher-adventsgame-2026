/**
 * Seitenhintergrund der Startseite (PageBackdrop + home.css): rein dekorativ, wenige Elemente, identisches HTML auf
 * Server und Browser, wird bei Statusänderungen nicht neu gerendert, animiert nur transform/opacity, pausiert hinter
 * dem Spiel-Dialog und steht bei reduzierter Bewegung still. (Aussehen und Bildrate: echter Chrome, siehe
 * _verification/home-background-2026-11-20/.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { PageBackdrop } from "@/components/home/PageBackdrop";

afterEach(cleanup);
const css = readFileSync(resolve(__dirname, "../styles/home.css"), "utf8");
const block = (selectorStart: string) => {
  const i = css.indexOf(selectorStart);
  return i < 0 ? "" : css.slice(i, css.indexOf("}", i) + 1);
};

describe("PageBackdrop", () => {
  it("rein dekorativ: aria-hidden, kein Text, keine fokussierbaren Elemente", () => {
    const { getByTestId } = render(<PageBackdrop />);
    const el = getByTestId("page-backdrop");
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.textContent).toBe("");
    expect(el.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);
  });

  it("schlank: höchstens 25 Elemente (Schnee als 3 gekachelte Ebenen statt vieler Flocken)", () => {
    const { getByTestId } = render(<PageBackdrop />);
    const el = getByTestId("page-backdrop");
    expect(el.querySelectorAll("*").length).toBeLessThanOrEqual(25);
    expect(el.querySelectorAll(".home-sky-snow")).toHaveLength(3);
    expect(el.querySelectorAll(".home-sky-star").length).toBeGreaterThan(0);
    expect(el.querySelectorAll(".home-sky-glint").length).toBeGreaterThan(0);
    expect(el.querySelectorAll(".home-sky-sparkle").length).toBeGreaterThan(0);
  });

  it("deterministisch: Server-HTML bei jedem Rendern identisch (keine Zufallswerte)", () => {
    expect(renderToString(<PageBackdrop />)).toBe(renderToString(<PageBackdrop />));
  });

  it("memo: wird bei Statusänderungen der Startseite nicht neu gerendert", () => {
    expect((PageBackdrop as unknown as { $$typeof: symbol }).$$typeof).toBe(
      Symbol.for("react.memo"),
    );
  });
});

describe("home.css – Hintergrund", () => {
  it("fest hinter allen Inhalten, ohne Einfluss auf Layout und Klicks", () => {
    const sky = block(".home-sky {");
    expect(sky).toMatch(/position:\s*fixed/);
    expect(sky).toMatch(/z-index:\s*-1/);
    expect(sky).toMatch(/pointer-events:\s*none/);
    expect(sky).toMatch(/linear-gradient/);
    expect(sky).toMatch(/radial-gradient/);
    expect(block(".home {")).toMatch(/isolation:\s*isolate/);
  });

  it("nie heller als Switcher-Grün: Verlauf und Licht mischen kein Weiss/Gelb (Kontrast weisser Überschriften)", () => {
    for (const sel of [".home-sky {", ".home-sky-glow {"]) {
      const b = block(sel);
      expect(b, sel).not.toMatch(/--sw-white|--sw-yellow/);
    }
    // warmer Ton in derselben Helligkeit wie #577b67 (OKLCH L ≈ 0.545)
    const warm = /--home-warm:\s*oklch\(([\d.]+)/.exec(css);
    expect(Number(warm?.[1])).toBeLessThanOrEqual(0.545);
    const emerald = /--home-emerald:\s*oklch\(([\d.]+)/.exec(css);
    expect(Number(emerald?.[1])).toBeLessThanOrEqual(0.545);
  });

  it("Animationen nur über transform und opacity (günstig, ohne Neuzeichnen)", () => {
    const frames = [...css.matchAll(/@keyframes (home-sky-[\w-]+)\s*\{([\s\S]*?)\n\}/g)];
    expect(frames.map((f) => f[1]).sort()).toEqual(
      [
        "home-sky-breathe",
        "home-sky-fall",
        "home-sky-rise",
        "home-sky-sparkle",
        "home-sky-twinkle",
      ].sort(),
    );
    for (const [, name, body] of frames) {
      const props = [...body!.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      for (const p of props) expect(["opacity", "transform"], `${name}: ${p}`).toContain(p);
    }
  });

  it("pausiert, solange der Spiel-Dialog offen ist", () => {
    expect(css).toMatch(
      /body:has\(\.home-dialog\) \.home-sky,\s*body:has\(\.home-dialog\) \.home-sky \*\s*\{\s*animation-play-state:\s*paused;/,
    );
  });

  it("reduzierte Bewegung: Schnee, Teilchen, Glitzer aus; Sterne und Licht ohne Animation", () => {
    const media =
      css
        .split("@media (prefers-reduced-motion: reduce)")
        .slice(1)
        .find((m) => m.includes(".home-sky-snow")) ?? "";
    expect(media).toMatch(
      /\.home-sky-snow,\s*\.home-sky-glint,\s*\.home-sky-sparkle\s*\{\s*display:\s*none;/,
    );
    expect(media).toMatch(/\.home-sky-star,\s*\.home-sky-glow\s*\{\s*animation:\s*none;/);
  });
});
