/**
 * Gesamtrangliste – reine Ranglisten-Logik (ohne Datenquelle).
 *
 * Es gibt noch keine echte Rangliste: Die Datenbank-Anbindung ist nicht freigegeben. Die Startseite übergibt deshalb
 * `null` (Zustand «noch nicht verfügbar») – hier stehen bewusst KEINE Beispieldaten. Sobald die freigegebene
 * Schnittstelle Einträge liefert, werden sie mit rankLeaderboard() geordnet und mit withMovement() gegen den vorherigen
 * Stand verglichen.
 *
 * Regeln:
 *  - mehr Punkte = besser; Punkte werden auf ganze, nicht negative Zahlen begrenzt
 *  - gleiche Punkte = gleicher Platz («Wettkampf-Rangfolge»: 1, 2, 2, 4); innerhalb gleicher Punkte stabil nach Name
 *  - Bewegung: Vergleich mit dem Platz im vorherigen Stand (über die id): hoch, runter, gleich oder neu
 */

export interface LeaderboardInput {
  /** stabile, undurchsichtige Kennung (nie eine Shopify-Kunden-ID) */
  id: string;
  name: string;
  points: number;
  /** eigener Eintrag des angemeldeten Spielers */
  isMe?: boolean;
}

export type Movement =
  { kind: "up"; by: number } | { kind: "down"; by: number } | { kind: "same" } | { kind: "new" };

export interface RankedEntry extends LeaderboardInput {
  points: number;
  position: number;
  /** teilt den Platz mit mindestens einem anderen Eintrag */
  tied: boolean;
  movement: Movement;
}

const cleanPoints = (p: number) => (Number.isFinite(p) ? Math.max(0, Math.floor(p)) : 0);
const byName = new Intl.Collator("de-CH", { sensitivity: "base" });

/** Ordnet Einträge und vergibt Plätze (gleiche Punkte → gleicher Platz). Bewegung: «new» bis withMovement() läuft. */
export function rankLeaderboard(entries: readonly LeaderboardInput[]): RankedEntry[] {
  const sorted = entries
    .map((e) => ({ ...e, points: cleanPoints(e.points) }))
    .sort(
      (a, b) => b.points - a.points || byName.compare(a.name, b.name) || (a.id < b.id ? -1 : 1),
    );
  const count = new Map<number, number>();
  for (const e of sorted) count.set(e.points, (count.get(e.points) ?? 0) + 1);
  let position = 0;
  let last: number | null = null;
  return sorted.map((e, i) => {
    if (e.points !== last) {
      position = i + 1;
      last = e.points;
    }
    return { ...e, position, tied: (count.get(e.points) ?? 0) > 1, movement: { kind: "new" } };
  });
}

export function movementBetween(previous: number | undefined, current: number): Movement {
  if (previous === undefined) return { kind: "new" };
  if (current < previous) return { kind: "up", by: previous - current };
  if (current > previous) return { kind: "down", by: current - previous };
  return { kind: "same" };
}

/** Rangliste mit Bewegung gegenüber einem früheren Stand (z. B. letzter Abruf); ohne früheren Stand: alle «new». */
export function withMovement(
  previous: readonly RankedEntry[] | null,
  current: readonly LeaderboardInput[],
): RankedEntry[] {
  const before = new Map((previous ?? []).map((e) => [e.id, e.position]));
  return rankLeaderboard(current).map((e) => ({
    ...e,
    movement: previous ? movementBetween(before.get(e.id), e.position) : { kind: "new" },
  }));
}

/**
 * Datenstand für die Anzeige: «unavailable» = noch keine freigegebene Datenquelle (heute immer),
 * «loading» / «error» für die spätere Anbindung, «ready» mit geordneten Einträgen.
 */
export type LeaderboardState =
  | { status: "unavailable" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; entries: RankedEntry[] };

/** Heute gibt es keine Datenquelle – ausdrücklich kein Platzhalter mit erfundenen Spielern. */
export const NO_LEADERBOARD: LeaderboardState = { status: "unavailable" };
