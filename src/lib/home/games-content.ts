/**
 * Inhalte der Startseite je Spiel (nur Darstellung). Name, Advent, Datum, Kurzbeschreibung und Route kommen
 * unverändert aus src/game/games.ts (eingefroren, einzige Quelle) – hier stehen nur Bild und Spielanleitung.
 *
 * - Bild: echte Bildschirmaufnahme des jeweiligen Spiels (aufgenommen 20.11.2026 im lokalen Dev-Server, 390×844
 *   logisch, @2x WebP) unter public/assets/07_Startseite/. Fehlt die Datei, zeigt die Karte eine Platzhalterfläche.
 * - Anleitung: wörtlich der Hinweistext, den das Spiel selbst beim Start zeigt (hint= in src/routes/spiel.*.tsx),
 *   in Sätze geteilt. src/test/home-content.test.ts prüft, dass jeder Satz dort wirklich vorkommt.
 */
import type { Asset } from "@/game/assets";
import { GAMES, type GameMeta, type GameSlug } from "@/game/games";

const HOME = "07_Startseite";
const screen = (slug: GameSlug, color: string): Asset => ({
  src: `/assets/${HOME}/screen_${slug}.webp`,
  w: 390,
  h: 844,
  color,
  label: `Spielszene ${slug}`,
});

export interface HomeGameContent {
  game: GameMeta;
  /** echte Spielszene (Hochformat 390×844) */
  art: Asset;
  /** Bildausschnitt für querformatige Flächen (CSS object-position) */
  focus: string;
  /** Schritte «So geht's» – wörtlich aus dem Spiel */
  howTo: string[];
  /** Tastatur-Hinweis aus dem Spiel (nur am Computer sinnvoll) */
  keyboard?: string;
}

const CONTENT: Record<GameSlug, Omit<HomeGameContent, "game">> = {
  tauchgang: {
    art: screen("tauchgang", "#1b5c7a"),
    focus: "50% 28%",
    howTo: [
      "Gedrückt halten zum Steigen, loslassen zum Sinken.",
      "Hol in den leuchtenden Lücken zwischen den Eisschollen Luft.",
    ],
  },
  farbenlager: {
    art: screen("farbenlager", "#8b6b45"),
    focus: "50% 61%",
    howTo: [
      "Wische jedes Teil in die Kiste seiner Farbe.",
      "Die Farbe der Kiste zählt, nicht die Schrift.",
      "Teile ohne passende Kiste lässt du durchlaufen.",
      "Wische direkt auf dem Teil, das du einsortieren willst.",
    ],
    keyboard: "Tastatur: ← ↓ → sortiert, ↑ wählt das nächste Teil.",
  },
  geschenkturm: {
    art: screen("geschenkturm", "#2b3561"),
    focus: "50% 80%",
    howTo: [
      "Tippe (oder Leertaste), wenn das Geschenk genau über dem Turm schwebt.",
      "Staple genau – sonst wird der Turm wackelig.",
    ],
  },
  bescherung: {
    art: screen("bescherung", "#1d2b4f"),
    focus: "50% 76%",
    howTo: [
      "Drücken, nach oben ziehen, loslassen: Je weiter du ziehst, desto weiter fliegt das Geschenk.",
      "Der Wal wirft nach hinten in die Kamine – kein Haus darf leer ausgehen.",
    ],
    keyboard: "Tastatur: Pfeiltasten zielen, Leertaste wirft.",
  },
};

export const HOME_GAMES: HomeGameContent[] = GAMES.map((game) => ({ game, ...CONTENT[game.slug] }));

export const homeGame = (slug: string): HomeGameContent | undefined =>
  HOME_GAMES.find((g) => g.game.slug === slug);

/** «2026-11-29» → «29. November 2026» (feste Schreibweise, unabhängig von der Gerätesprache). */
const MONTHS = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
export function adventDateLabel(game: GameMeta): string {
  const [y, m, d] = game.iso.split("-").map(Number) as [number, number, number];
  return `${d}. ${MONTHS[m - 1]} ${y}`;
}
