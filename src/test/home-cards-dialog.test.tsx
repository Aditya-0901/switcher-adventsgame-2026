/**
 * Gestaltungssystem der Spielkarten und des Spiel-Dialogs (GameCard, GameDialog, home.css): alle vier Spiele mit
 * derselben Struktur und ihrer eigenen Farbe/Szene, Schliessen-Knopf ausserhalb des scrollenden Inhalts (immer
 * sichtbar), abgedunkelter und weichgezeichneter Hintergrund, Hover nur mit Maus, ruhige Fassung bei reduzierter
 * Bewegung. (Aussehen, Kontrast, Animation und Mobil-Layout im echten Chrome: _verification/home-cards-2026-11-20/.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameCard } from "@/components/home/GameCard";
import { GameDialog, type DialogAction } from "@/components/home/GameDialog";
import { HOME_GAMES } from "@/lib/home/games-content";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);
const css = readFileSync(resolve(__dirname, "../styles/home.css"), "utf8");
const block = (selectorStart: string) => {
  const i = css.indexOf(selectorStart);
  return i < 0 ? "" : css.slice(i, css.indexOf("}", i) + 1);
};
const UNAVAILABLE: DialogAction = { kind: "unavailable", reason: "Grund" };

describe("Spielkarten: ein System für alle vier Spiele", () => {
  it.each(HOME_GAMES.map((c) => [c.game.slug, c] as const))(
    "%s: eigene Farbe und Szene, Türchen-Nummer, Datum, Name, Text, Aktion",
    (_slug, c) => {
      render(<GameCard content={c} current={false} onOpen={() => {}} />);
      const card = screen.getByRole("button");
      expect(card.style.getPropertyValue("--card-tint")).toBe(c.art.color);
      expect(card.querySelector("img")).toHaveAttribute("src", c.art.src);
      const door = card.querySelector(".home-card-door")!;
      expect(door).toHaveAttribute("aria-hidden", "true");
      expect(door.textContent).toBe(String(c.game.advent));
      for (const cls of [
        "home-card-media",
        "home-card-body",
        "home-card-title",
        "home-card-text",
        "home-card-cta",
      ])
        expect(card.querySelectorAll(`.${cls}`), cls).toHaveLength(1);
      expect(card.querySelector(".home-card-title")!.textContent).toBe(c.game.name);
      expect(card.querySelector(".home-card-now")).toBeNull();
    },
  );

  it("«Aktuell» nur auf der Karte des aktuellen Spiels", () => {
    render(<GameCard content={HOME_GAMES[2]!} current onOpen={() => {}} />);
    const card = screen.getByRole("button");
    expect(card).toHaveAttribute("data-current", "true");
    expect(within(card).getByText("Aktuell")).toBeInTheDocument();
  });

  it("Klick übergibt die Karte (für die Fokus-Rückgabe)", () => {
    const onOpen = vi.fn();
    render(<GameCard content={HOME_GAMES[0]!} current={false} onOpen={onOpen} />);
    screen.getByRole("button").click();
    expect(onOpen).toHaveBeenCalledWith(screen.getByRole("button"));
  });
});

describe("Spiel-Dialog: gleiches Layout für alle vier Spiele", () => {
  it.each(HOME_GAMES.map((c) => [c.game.slug, c] as const))(
    "%s: Bühne mit Spielfarbe und Szene, Inhalt, Aktionen unten, Schliessen immer sichtbar",
    (_slug, c) => {
      render(
        <GameDialog
          content={c}
          open
          onOpenChange={() => {}}
          play={{ kind: "link" }}
          score={UNAVAILABLE}
          best={null}
        />,
      );
      const d = screen.getByRole("dialog");
      expect(d.style.getPropertyValue("--card-tint")).toBe(c.art.color);
      const stage = d.querySelector<HTMLElement>(".home-dialog-stage")!;
      expect(stage.style.getPropertyValue("--shot")).toBe(`url("${c.art.src}")`);
      // genau ein Bild (das verschwommene Abbild ist reiner CSS-Hintergrund)
      expect(within(d).getAllByRole("img")).toHaveLength(1);
      expect(stage.querySelector(".home-dialog-door")!.textContent).toBe(String(c.game.advent));
      // Aktionen gemeinsam im Fussbereich (mobil angeheftet)
      const footer = d.querySelector(".home-dialog-footer")!;
      expect(footer.querySelector('[data-action="play"]')).not.toBeNull();
      expect(footer.querySelector('[data-action="score"]')).not.toBeNull();
      // Schliessen liegt ausserhalb des scrollenden Inhalts → scrollt nie aus dem Bild
      const close = within(d).getByRole("button", { name: "Schliessen" });
      expect(d.querySelector(".home-dialog-scroll")!.contains(close)).toBe(false);
      expect(close.parentElement).toBe(d);
      // Tastatur-Hinweis nur bei Spielen, die einen haben
      expect(d.querySelector(".home-howto-keys") !== null).toBe(Boolean(c.keyboard));
    },
  );

  it("eigene Bestleistung als Hinweis, nur wenn vorhanden", () => {
    render(
      <GameDialog
        content={HOME_GAMES[1]!}
        open
        onOpenChange={() => {}}
        play={{ kind: "link" }}
        score={{ kind: "link" }}
        best={512}
      />,
    );
    expect(screen.getByText("Deine Bestleistung: 512 Punkte")).toBeInTheDocument();
  });
});

describe("home.css – Karten und Dialog", () => {
  it("Hintergrund hinter dem Dialog: abgedunkelt und weichgezeichnet (nur Standard-Eigenschaft)", () => {
    const o = block("\n.home-overlay {\n  position: fixed;");
    expect(o).toMatch(/backdrop-filter:\s*blur\(\d+px\)/);
    expect(o).toMatch(/background:\s*oklch\([^)]*\/\s*0\.\d+\)/);
    expect(o).not.toMatch(/-webkit-backdrop-filter/);
  });

  it("Dialog bleibt hell; Schliessen absolut oben rechts", () => {
    expect(block(".home-dialog {")).toMatch(/background:\s*var\(--sw-white\)/);
    expect(block(".home-close {")).toMatch(/position:\s*absolute/);
  });

  it("Karten-Hover nur bei Geräten mit Maus (kein klebender Hover auf Touch)", () => {
    // ausserhalb von @media (hover: hover) darf :hover nur in der Fassung für reduzierte Bewegung vorkommen (setzt zurück)
    const hover = css.indexOf("@media (hover: hover)");
    expect(hover).toBeGreaterThan(0);
    const reduced = css.lastIndexOf("@media (prefers-reduced-motion: reduce)");
    const outside = css.slice(0, hover) + css.slice(css.indexOf("\n}\n", hover), reduced);
    expect(outside).not.toMatch(/\.home-card:hover/);
  });

  it("Kartenfläche dunkel genug für weisse Schrift: Spielfarbe mit Switcher-Schwarz gemischt", () => {
    expect(block(".home-card {")).toMatch(
      /--card-deep:\s*color-mix\(in oklab, var\(--card-tint[^)]*\)\) (\d+)%, var\(--sw-black\)\)/,
    );
    const pct = Number(/--card-deep:[^;]*\) (\d+)%, var\(--sw-black\)/.exec(css)?.[1]);
    expect(pct).toBeLessThanOrEqual(60);
  });

  it("reduzierte Bewegung: kein Schimmer, kein Puls, keine Staffelung – nur kurze Überblendung", () => {
    const media = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    expect(media).toMatch(/\.home-card-sheen\s*\{\s*display:\s*none;/);
    expect(media).toMatch(
      /\.home-card-now-dot::after,\s*\.home-dialog-stars\s*\{\s*animation:\s*none;/,
    );
    expect(media).toMatch(
      /\.home-dialog\[data-state="open"\] \.home-dialog-shot,\s*\.home-dialog\[data-state="open"\] \.home-dialog-body > \*\s*\{\s*animation:\s*none;/,
    );
    expect(media).toMatch(
      /\.home-dialog\[data-state="open"\],\s*\.home-overlay\[data-state="open"\]\s*\{\s*animation:\s*home-fade-in 0\.12s/,
    );
  });
});
