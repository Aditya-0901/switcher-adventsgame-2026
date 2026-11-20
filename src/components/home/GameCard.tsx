/**
 * Spielkarte der Startseite – ein Gestaltungssystem für alle vier Spiele: echte Spielszene oben, die nahtlos in eine
 * tiefe Fläche in der Farbe des Spiels übergeht (--card-tint aus der Spielgrafik, abgedunkelt), darauf Advent-Nummer
 * wie ein Adventskalender-Türchen, Datum, Name, Kurzbeschreibung und ein klarer Hinweis zum Öffnen. Feine goldene
 * Kante als einziges Weihnachtsdetail; beim Darüberfahren hebt sich die Karte, das Bild zoomt leicht und ein
 * Lichtschimmer zieht einmal darüber (home.css, bei reduzierter Bewegung aus).
 *
 * Die ganze Karte ist ein Button, der den Spiel-Dialog öffnet (keine Navigation). Jeder veränderliche Text steht als
 * einzelner String in einem eigenen Element (Browser-Übersetzung, vgl. src/test/translation-safety.test.tsx).
 */
import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { adventDateLabel, type HomeGameContent } from "@/lib/home/games-content";
import { GameArt } from "./GameArt";

export function GameCard({
  content,
  current,
  onOpen,
}: {
  content: HomeGameContent;
  current: boolean;
  onOpen: (trigger: HTMLElement) => void;
}) {
  const { game, art, focus } = content;
  const date = adventDateLabel(game);
  return (
    <button
      type="button"
      onClick={(e) => onOpen(e.currentTarget)}
      aria-haspopup="dialog"
      aria-label={`${game.name}, ${game.advent}. Advent, ${date}: Details ansehen`}
      data-game={game.slug}
      data-current={current ? "true" : undefined}
      className="home-card group"
      style={{ "--card-tint": art.color } as CSSProperties}
    >
      <span className="home-card-media">
        <GameArt art={art} focus={focus} alt="" className="home-card-art" />
        <span className="home-card-sheen" aria-hidden="true" />
        <span className="home-card-door" aria-hidden="true">
          {String(game.advent)}
        </span>
        {current && (
          <span className="home-card-now">
            <span className="home-card-now-dot" aria-hidden="true" />
            <span>Aktuell</span>
          </span>
        )}
      </span>
      <span className="home-card-body">
        <span className="home-card-meta">
          <span className="home-card-advent">{`${game.advent}. Advent`}</span>
          <span className="home-card-date">{date}</span>
        </span>
        <span className="home-card-title">{game.name}</span>
        <span className="home-card-text">{game.short}</span>
        <span className="home-card-cta">
          <span>Details ansehen</span>
          <span className="home-card-arrow" aria-hidden="true">
            <ArrowRight className="h-4 w-4" />
          </span>
        </span>
      </span>
    </button>
  );
}
