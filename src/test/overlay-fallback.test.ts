import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Pause-/Spielende-Abdunkelung: ohne color-mix() muss eine halbtransparente rgba-Fläche gelten (nicht deckend schwarz),
 * die exakt dem Token --sw-black mit gleicher Deckkraft entspricht; color-mix() nur hinter @supports.
 */
const css = readFileSync(path.resolve(__dirname, "../styles.css"), "utf8");

/** oklch → sRGB 0…255 (CSS Color 4). */
function oklchToRgb(L: number, C: number, h: number) {
  const a = C * Math.cos((h * Math.PI) / 180),
    b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((v) =>
    Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)),
  );
}

const supportsStart = css.indexOf("@supports (color: color-mix(in oklab, red, red))");
const supportsBlock = css.slice(supportsStart, css.indexOf("\n}", supportsStart));
/** Erste Regel für den Selektor ausserhalb von @supports. */
const baseRule = (sel: string) => {
  const re = new RegExp(`(^|\\n)${sel.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "g");
  for (const m of css.matchAll(re)) if (m.index < supportsStart || supportsStart < 0) return m[2]!;
  return "";
};

describe("Overlay-Abdunkelung ohne color-mix()", () => {
  const token = css.match(/--sw-black:\s*oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/)!;
  const black = oklchToRgb(Number(token[1]), Number(token[2]), Number(token[3]));

  it.each([
    [".pause-overlay", 55],
    [".game-over-dim", 45],
  ])("%s: halbtransparente Fallback-Farbe = --sw-black bei %i %", (sel, pct) => {
    const rule = baseRule(sel);
    expect(rule).not.toContain("color-mix");
    const m = rule.match(/background:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
    expect(m, `${sel} braucht eine rgba-Fallback-Fläche`).not.toBeNull();
    expect([Number(m![1]), Number(m![2]), Number(m![3])]).toEqual(black);
    expect(Number(m![4])).toBeCloseTo(pct / 100, 6);
  });

  it.each([
    [".pause-overlay", 55],
    [".game-over-dim", 45],
  ])("%s: moderne Browser nutzen weiterhin color-mix() mit dem Token (%i %)", (sel, pct) => {
    expect(supportsStart).toBeGreaterThan(-1);
    expect(supportsBlock).toContain(
      `${sel} { background: color-mix(in oklab, var(--sw-black) ${pct}%, transparent); }`,
    );
  });
});
