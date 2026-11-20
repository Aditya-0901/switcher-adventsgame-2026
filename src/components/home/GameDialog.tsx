/**
 * Spiel-Dialog der Startseite – grosses, rechteckiges Fenster, gleiches Gestaltungssystem für alle vier Spiele:
 * links die Bühne in der Farbe des Spiels mit der ganzen echten Spielszene im Telefonformat (dahinter dieselbe Szene
 * weich verschwommen, wenige funkelnde Sterne, Advent-Nummer als Kalendertürchen), rechts Advent und Datum, Name,
 * Beschreibung, «So geht's», JETZT SPIELEN, DEINE PUNKTE ANSEHEN; Schliessen oben rechts. Mobil: Szene als Banner
 * oben, die beiden Knöpfe bleiben beim Scrollen unten sichtbar.
 *
 * Radix Dialog liefert das Verhalten: Fokus bleibt im Dialog (Tab/Shift+Tab), Escape und Klick ausserhalb schliessen,
 * Hintergrund scrollt nicht (Scrollleisten-Breite wird ausgeglichen – kein Springen), Titel/Beschreibung sind per aria
 * verknüpft. Ein- und Ausblenden: home.css (data-state), Radix wartet beim Schliessen auf das Ende der Animation. Der
 * Hintergrund wird über das Overlay abgedunkelt und weichgezeichnet.
 * Fokus beim Schliessen: Radix gibt ihn im modalen Modus nur an ein eigenes Trigger-Element zurück – geöffnet wird
 * hier von einer Karte, deshalb übernimmt returnFocus() das (sonst landete der Fokus auf <body>).
 */
import * as D from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import { Keyboard, Play, Trophy, X } from "lucide-react";
import { useRef, type CSSProperties } from "react";
import { adventDateLabel, type HomeGameContent } from "@/lib/home/games-content";
import { GameArt } from "./GameArt";

/** Was ein Knopf im Dialog tut: echte Route (angemeldet), Anmeldung mit Rücksprung, oder (noch) nicht möglich. */
export type DialogAction =
  | { kind: "link" }
  | { kind: "login"; onClick: () => void }
  | { kind: "unavailable"; reason: string };

const primary = "home-btn btn-yellow home-dialog-btn";
const secondary = "home-btn home-btn-ghost home-dialog-btn disabled:cursor-not-allowed";

export function GameDialog({
  content,
  open,
  onOpenChange,
  play,
  score,
  best,
  returnFocus,
}: {
  content: HomeGameContent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  play: DialogAction;
  score: DialogAction;
  /** eigene Bestleistung (echte lokale Daten) oder null */
  best: number | null;
  /** setzt den Fokus nach dem Schliessen zurück auf das auslösende Element */
  returnFocus?: () => void;
}) {
  const playRef = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  if (!content) return null;
  const { game, art, focus, howTo, keyboard } = content;
  const date = adventDateLabel(game);

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="home-overlay" data-testid="game-dialog-overlay" />
        <D.Content
          className="home-dialog"
          data-game={game.slug}
          style={{ "--card-tint": art.color } as CSSProperties}
          onOpenAutoFocus={(e) => {
            // Fokus auf die Hauptaktion statt auf das Schliessen-Kreuz
            e.preventDefault();
            playRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            returnFocus?.();
          }}
        >
          <div className="home-dialog-scroll">
            <div className="home-dialog-grid">
              <div
                className="home-dialog-stage"
                style={{ "--shot": `url("${art.src}")` } as CSSProperties}
              >
                <span className="home-dialog-stars" aria-hidden="true" />
                <span className="home-dialog-door" aria-hidden="true">
                  {String(game.advent)}
                </span>
                <GameArt
                  art={art}
                  focus={focus}
                  alt={`Szene aus dem Spiel ${game.name}`}
                  eager
                  className="home-dialog-shot"
                />
              </div>

              <div className="home-dialog-body">
                <p className="home-dialog-kicker">{`${game.advent}. Advent · ${date}`}</p>
                <D.Title className="home-dialog-title">{game.name}</D.Title>
                <D.Description className="home-dialog-lead">{game.short}</D.Description>

                <section className="home-howto" aria-labelledby={`howto-${game.slug}`}>
                  <h3 id={`howto-${game.slug}`} className="home-howto-title">
                    So geht's
                  </h3>
                  <ol className="home-howto-steps">
                    {howTo.map((step, i) => (
                      <li key={step}>
                        <span aria-hidden="true" className="home-howto-num">
                          {String(i + 1)}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  {keyboard && (
                    <p className="home-howto-keys">
                      <Keyboard aria-hidden="true" className="h-4 w-4 shrink-0" />
                      <span>{keyboard}</span>
                    </p>
                  )}
                </section>

                {best !== null && (
                  <p className="home-dialog-best">
                    <Trophy aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span>{`Deine Bestleistung: ${best} Punkte`}</span>
                  </p>
                )}

                <div className="home-dialog-footer">
                  <div className="home-dialog-actions">
                    {play.kind === "link" ? (
                      <Link ref={playRef} to={game.path} className={primary} data-action="play">
                        <Play aria-hidden="true" className="h-5 w-5" />
                        <span>Jetzt spielen</span>
                      </Link>
                    ) : (
                      <button
                        ref={playRef}
                        type="button"
                        className={primary}
                        data-action="play"
                        onClick={play.kind === "login" ? play.onClick : undefined}
                        disabled={play.kind === "unavailable"}
                      >
                        <Play aria-hidden="true" className="h-5 w-5" />
                        <span>
                          {play.kind === "login" ? "Anmelden und spielen" : "Jetzt spielen"}
                        </span>
                      </button>
                    )}
                    {score.kind === "link" ? (
                      <Link
                        to="/ergebnis/$spiel"
                        params={{ spiel: game.slug }}
                        className={secondary}
                        data-action="score"
                      >
                        <Trophy aria-hidden="true" className="h-5 w-5" />
                        <span>Deine Punkte ansehen</span>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className={secondary}
                        data-action="score"
                        onClick={score.kind === "login" ? score.onClick : undefined}
                        disabled={score.kind === "unavailable"}
                        aria-describedby={
                          score.kind === "unavailable" ? `score-note-${game.slug}` : undefined
                        }
                      >
                        <Trophy aria-hidden="true" className="h-5 w-5" />
                        <span>Deine Punkte ansehen</span>
                      </button>
                    )}
                  </div>
                  {score.kind === "unavailable" && score.reason && (
                    <p id={`score-note-${game.slug}`} className="home-dialog-note">
                      {score.reason}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <D.Close className="home-close" aria-label="Schliessen">
            <X aria-hidden="true" className="h-5 w-5" />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
