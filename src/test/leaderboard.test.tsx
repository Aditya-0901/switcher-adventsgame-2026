/**
 * Gesamtrangliste: Rangfolge (gleiche Punkte = gleicher Platz), Auf-/Abstieg beim Überholen, Darstellung – und dass
 * ohne freigegebene Datenquelle keine erfundenen Spieler erscheinen.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Leaderboard, RankList } from "@/components/home/Leaderboard";
import {
  NO_LEADERBOARD,
  movementBetween,
  rankLeaderboard,
  withMovement,
  type LeaderboardInput,
} from "@/lib/leaderboard";

afterEach(cleanup);

const E = (id: string, name: string, points: number, isMe = false): LeaderboardInput => ({
  id,
  name,
  points,
  isMe,
});

describe("rankLeaderboard", () => {
  it("ordnet nach Punkten absteigend", () => {
    const r = rankLeaderboard([E("a", "Anna", 100), E("b", "Ben", 300), E("c", "Cleo", 200)]);
    expect(r.map((e) => [e.name, e.position])).toEqual([
      ["Ben", 1],
      ["Cleo", 2],
      ["Anna", 3],
    ]);
    expect(r.every((e) => !e.tied)).toBe(true);
  });

  it("gleiche Punkte → gleicher Platz, danach wird gezählt (1, 2, 2, 4); innerhalb stabil nach Name", () => {
    const r = rankLeaderboard([
      E("d", "Dora", 500),
      E("z", "Zoe", 400),
      E("b", "Bea", 400),
      E("c", "Carl", 100),
    ]);
    expect(r.map((e) => [e.name, e.position, e.tied])).toEqual([
      ["Dora", 1, false],
      ["Bea", 2, true],
      ["Zoe", 2, true],
      ["Carl", 4, false],
    ]);
  });

  it("alle gleichauf → alle Platz 1", () => {
    const r = rankLeaderboard([E("a", "A", 50), E("b", "B", 50), E("c", "C", 50)]);
    expect(r.map((e) => e.position)).toEqual([1, 1, 1]);
    expect(r.every((e) => e.tied)).toBe(true);
  });

  it("Punkte werden bereinigt (ganzzahlig, nicht negativ, ungültig → 0)", () => {
    const r = rankLeaderboard([E("a", "A", 12.9), E("b", "B", -5), E("c", "C", Number.NaN)]);
    expect(r.map((e) => [e.name, e.points, e.position])).toEqual([
      ["A", 12, 1],
      ["B", 0, 2],
      ["C", 0, 2],
    ]);
  });

  it("leere Liste bleibt leer", () => expect(rankLeaderboard([])).toEqual([]));
});

describe("Bewegung beim Überholen", () => {
  it("movementBetween", () => {
    expect(movementBetween(undefined, 3)).toEqual({ kind: "new" });
    expect(movementBetween(5, 2)).toEqual({ kind: "up", by: 3 });
    expect(movementBetween(1, 4)).toEqual({ kind: "down", by: 3 });
    expect(movementBetween(2, 2)).toEqual({ kind: "same" });
  });

  it("Cleo überholt Ben: Cleo hoch, Ben runter, Anna unverändert, Neuling «new»", () => {
    const before = rankLeaderboard([E("a", "Anna", 900), E("b", "Ben", 500), E("c", "Cleo", 400)]);
    const after = withMovement(before, [
      E("a", "Anna", 950),
      E("b", "Ben", 520),
      E("c", "Cleo", 700),
      E("d", "Dino", 100),
    ]);
    const by = Object.fromEntries(after.map((e) => [e.name, [e.position, e.movement]]));
    expect(by["Anna"]).toEqual([1, { kind: "same" }]);
    expect(by["Cleo"]).toEqual([2, { kind: "up", by: 1 }]);
    expect(by["Ben"]).toEqual([3, { kind: "down", by: 1 }]);
    expect(by["Dino"]).toEqual([4, { kind: "new" }]);
  });

  it("Gleichstand nach dem Aufholen: beide gleicher Platz, Bewegung aus dem Platz", () => {
    const before = rankLeaderboard([E("a", "Anna", 300), E("b", "Ben", 200)]);
    const after = withMovement(before, [E("a", "Anna", 300), E("b", "Ben", 300)]);
    expect(after.map((e) => [e.name, e.position, e.tied, e.movement.kind])).toEqual([
      ["Anna", 1, true, "same"],
      ["Ben", 1, true, "up"],
    ]);
  });

  it("ohne früheren Stand: alle «new»", () => {
    expect(withMovement(null, [E("a", "A", 1)]).map((e) => e.movement)).toEqual([{ kind: "new" }]);
  });
});

describe("Darstellung", () => {
  it("heute ohne Datenquelle: Hinweis «bald verfügbar», keine Liste, keine erfundenen Namen", () => {
    render(<Leaderboard state={NO_LEADERBOARD} myPoints={null} />);
    expect(screen.getByText("Die Rangliste ist bald verfügbar")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Rangliste" })).toBeNull();
    for (const fake of ["Nina M.", "Reto K.", "Sandra B.", "Marco P."])
      expect(screen.queryByText(fake, { exact: false })).toBeNull();
    expect(screen.queryByText("Deine Ranglistenpunkte")).toBeNull();
  });

  it("angemeldet: eigene Ranglistenpunkte (Schweizer Schreibweise)", () => {
    render(<Leaderboard state={NO_LEADERBOARD} myPoints={1140} />);
    expect(screen.getByText("Deine Ranglistenpunkte")).toBeInTheDocument();
    expect(screen.getByText((1140).toLocaleString("de-CH"))).toBeInTheDocument();
  });

  it("echte Einträge: Plätze, Gleichstand «=», eigener Eintrag, Auf-/Abstieg mit Vorleseschrift", () => {
    const before = rankLeaderboard([E("a", "Anna", 900), E("b", "Ben", 500), E("c", "Cleo", 400)]);
    const entries = withMovement(before, [
      E("a", "Anna", 950),
      E("b", "Ben", 600),
      E("c", "Cleo", 600, true),
    ]);
    render(<Leaderboard state={{ status: "ready", entries }} myPoints={600} />);
    const rows = within(screen.getByRole("list", { name: "Rangliste" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByLabelText("Platz 1")).toHaveTextContent("1.");
    expect(within(rows[1]!).getByLabelText("Platz 2, gleichauf")).toHaveTextContent("=2");
    expect(within(rows[2]!).getByLabelText("Platz 2, gleichauf")).toHaveTextContent("=2");
    expect(screen.getByText("Cleo (du)")).toBeInTheDocument();
    expect(within(rows[0]!).getByLabelText("unverändert")).toBeInTheDocument();
    expect(screen.getByLabelText("1 Platz hoch")).toBeInTheDocument();
  });

  it("Laden, Fehler und leere Liste haben eigene Zustände", () => {
    const { rerender } = render(<Leaderboard state={{ status: "loading" }} myPoints={null} />);
    expect(screen.getByLabelText("Rangliste wird geladen")).toHaveAttribute("aria-busy", "true");
    rerender(<Leaderboard state={{ status: "error" }} myPoints={null} />);
    expect(screen.getByText("Gerade nicht erreichbar")).toBeInTheDocument();
    rerender(<Leaderboard state={{ status: "ready", entries: [] }} myPoints={null} />);
    expect(screen.getByText("Noch keine Einträge")).toBeInTheDocument();
  });

  it("RankList: Abstieg um mehrere Plätze", () => {
    const before = rankLeaderboard([E("a", "A", 3), E("b", "B", 2), E("c", "C", 1)]);
    render(
      <RankList entries={withMovement(before, [E("a", "A", 0), E("b", "B", 2), E("c", "C", 1)])} />,
    );
    expect(screen.getByLabelText("2 Plätze runter")).toBeInTheDocument();
  });
});
