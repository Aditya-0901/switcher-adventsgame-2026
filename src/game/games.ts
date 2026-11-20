export type GameSlug = "tauchgang" | "farbenlager" | "geschenkturm" | "bescherung";

export type GameMeta = {
  slug: GameSlug;
  advent: number;
  name: string;
  date: string; // dd.mm.yyyy
  iso: string;
  path: "/spiel/tauchgang" | "/spiel/farbenlager" | "/spiel/geschenkturm" | "/spiel/bescherung";
  short: string;
  cta: string;
  productIndex: number;
  /** Optional mehrere Produkte auf der Ergebnis-Karte. */
  productIndices?: number[];
  /** Optionaler Zusatz-Button auf dem Punktescreen. */
  extraLink?: { label: string; url: string };
  ready: boolean;
};

export const GAMES: GameMeta[] = [
  {
    slug: "tauchgang",
    advent: 1,
    name: "Tauchgang",
    date: "29.11.2026",
    iso: "2026-11-29",
    path: "/spiel/tauchgang",
    short: "Wal taucht unter dem Eis, sammelt Produkte und holt in Eislücken Luft.",
    cta: "Aufgetaucht? Die Winterkollektion wartet im Shop.",
    productIndex: 7,
    ready: true,
  },
  {
    slug: "farbenlager",
    advent: 2,
    name: "Farbenlager",
    date: "06.12.2026",
    iso: "2026-12-06",
    path: "/spiel/farbenlager",
    short: "Produkte auf dem Förderband per Wisch in die richtige Farbkiste sortieren.",
    cta: "Welche Farbe ist deine?",
    productIndex: 1,
    productIndices: [1, 2, 3],
    ready: true,
  },
  {
    slug: "geschenkturm",
    advent: 3,
    name: "Geschenkturm",
    date: "13.12.2026",
    iso: "2026-12-13",
    path: "/spiel/geschenkturm",
    short: "Pendelnde Pakete im richtigen Moment auf den Rücken des Wals stapeln.",
    cta: "Noch nicht alle Geschenke beisammen?",
    productIndex: 6,
    extraLink: { label: "Zum Geschenkeguide", url: "https://www.switcher.com" },
    ready: true,
  },
  {
    slug: "bescherung",
    advent: 4,
    name: "Bescherung",
    date: "20.12.2026",
    iso: "2026-12-20",
    path: "/spiel/bescherung",
    short: "Vom Schlitten aus Geschenke in die Kamine der vorbeiziehenden Häuser werfen.",
    cta: "Fehlt noch ein Geschenk?",
    productIndex: 0,
    extraLink: { label: "Zum Geschenkeguide", url: "https://www.switcher.com" },
    ready: true,
  },
];

export const getGame = (slug: string) => GAMES.find((g) => g.slug === slug);

/** Gutschein-Stufen je Spiel – einzige Quelle; per Bot-Simulation kalibriert (src/sim/calibrate.ts). */
const tiers = (a: number, b: number, c: number, d: number) => [
  { pct: 5, at: a },
  { pct: 10, at: b },
  { pct: 20, at: c },
  { pct: 30, at: d },
];
export const TIERS: Record<GameSlug, { pct: number; at: number }[]> = {
  tauchgang: tiers(130, 200, 280, 420),
  farbenlager: tiers(550, 900, 1500, 2600),
  // 15./16.11.2026: 20 %/30 % nach dem Spielfehler-Fix neu kalibriert (Option C, vom Auftraggeber gewählt; Beleg: _verification/geschenkturm-2026-11-15/VOUCHER-PROPOSAL.md)
  geschenkturm: tiers(440, 750, 1900, 2550),
  bescherung: tiers(300, 500, 650, 850),
};

/** Ranglistenpunkte: 30-%-Schwelle des Spiels = 1000, linear, max. 1200. */
export const RANK_CAP = 1200;
export function rankPoints(slug: GameSlug, score: number) {
  const top = TIERS[slug].find((t) => t.pct === 30)!.at;
  return Math.min(RANK_CAP, Math.round((Math.max(0, score) / top) * 1000));
}
export const totalRankPoints = (bests: Partial<Record<GameSlug, number>>) =>
  (Object.entries(bests) as [GameSlug, number][]).reduce((a, [slug, v]) => a + rankPoints(slug, v ?? 0), 0);

export const reachedTiers = (slug: GameSlug, score: number) =>
  TIERS[slug].filter((t) => score >= t.at).map((t) => t.pct);

export const voucherCode = (slug: GameSlug, pct: number) =>
  `WAL${getGame(slug)!.advent}-${pct}`;

/** Aktuelles Spiel nach Datum: letztes gestartetes, vor dem 1. Advent das erste. */
export function currentGame(today = new Date()): GameMeta {
  const iso = today.toISOString().slice(0, 10);
  const started = GAMES.filter((g) => g.iso <= iso);
  return started.at(-1) ?? GAMES[0]!;
}

export const SHOP_URL = "https://www.switcher.ch";
