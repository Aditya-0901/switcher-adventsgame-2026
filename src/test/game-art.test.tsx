/**
 * GameArt (Startseite): fehlt die Spielszene, erscheint eine Ersatzfläche. Ohne Beschreibung (Spielkarte – der Knopf
 * nennt das Spiel schon) ist sie rein dekorativ (aria-hidden, keine Bild-Rolle ohne Namen); mit Beschreibung
 * (Spiel-Dialog) bleibt sie ein benanntes Bild.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GameArt } from "@/components/home/GameArt";
import { GameCard } from "@/components/home/GameCard";
import { HOME_GAMES } from "@/lib/home/games-content";

afterEach(cleanup);
const { art, focus } = HOME_GAMES[0]!;
const failImage = (root: HTMLElement) => fireEvent.error(root.querySelector("img")!);

describe("GameArt – Ersatzfläche, wenn die Spielszene fehlt", () => {
  it("ohne Beschreibung: dekorativ, keine Bild-Rolle ohne Namen", () => {
    const { container } = render(<GameArt art={art} focus={focus} alt="" />);
    failImage(container);
    const fallback = container.firstElementChild as HTMLElement;
    expect(fallback.tagName).toBe("DIV");
    expect(fallback).toHaveAttribute("aria-hidden", "true");
    expect(fallback).not.toHaveAttribute("role");
    expect(fallback).not.toHaveAttribute("aria-label");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  it("mit Beschreibung: benanntes Bild", () => {
    const { container } = render(
      <GameArt art={art} focus={focus} alt="Szene aus dem Spiel Tauchgang" />,
    );
    failImage(container);
    expect(screen.getByRole("img", { name: "Szene aus dem Spiel Tauchgang" })).toBeInTheDocument();
    expect(container.firstElementChild).not.toHaveAttribute("aria-hidden");
  });

  it("Spielkarte mit fehlender Szene: kein unbenanntes Bild, der Knopf bleibt vollständig benannt", () => {
    const c = HOME_GAMES[1]!;
    render(<GameCard content={c} current={false} onOpen={() => {}} />);
    const card = screen.getByRole("button");
    failImage(card);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(card).toHaveAccessibleName(new RegExp(`^${c.game.name}, ${c.game.advent}\\. Advent`));
  });

  it("vorhandene Szene: Karte dekorativ (alt leer), Dialog-Bild benannt", () => {
    const { container } = render(<GameArt art={art} focus={focus} alt="" />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });
});
