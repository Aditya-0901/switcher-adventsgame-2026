/**
 * Gesamtrangliste – Darstellung (Podest, Top 10 + eigener Platz, Vorlesetexte, Zustände) und die Entwicklungs-
 * Vorschau mit Beispieldaten (nur Dev + lokaler Host + ?rangliste=vorschau, klar markiert, nie echte Daten).
 * Die Rangfolge selbst prüft src/test/leaderboard.test.tsx (unverändert).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Leaderboard, RankList, VISIBLE_ROWS } from "@/components/home/Leaderboard";
import {
  NO_LEADERBOARD,
  rankLeaderboard,
  withMovement,
  type LeaderboardInput,
} from "@/lib/leaderboard";
import { leaderboardPreview } from "@/lib/leaderboard-preview";

afterEach(cleanup);
const E = (id: string, points: number, isMe = false): LeaderboardInput => ({
  id,
  name: `Test ${id}`,
  points,
  isMe,
});
const rows = () => within(screen.getByRole("list", { name: "Rangliste" })).getAllByRole("listitem");

describe("Podest", () => {
  it("Plätze 1–3 als Podest in Vorlesereihenfolge 1, 2, 3; Medaillenfarbe nach Platz", () => {
    render(
      <RankList entries={rankLeaderboard([E("c", 300), E("a", 900), E("b", 600), E("d", 100)])} />,
    );
    const r = rows();
    expect(r.map((x) => x.getAttribute("data-podium"))).toEqual(["1", "2", "3", null]);
    expect(r.map((x) => x.getAttribute("data-medal"))).toEqual(["1", "2", "3", null]);
    expect(within(r[0]!).getByLabelText("Platz 1")).toHaveTextContent("1.");
  });

  it("gleichauf auf Platz 1: beide Gold («=1»), der nächste ist Platz 3 (Bronze)", () => {
    render(<RankList entries={rankLeaderboard([E("a", 500), E("b", 500), E("c", 100)])} />);
    const r = rows();
    expect(r.map((x) => x.getAttribute("data-medal"))).toEqual(["1", "1", "3"]);
    expect(within(r[1]!).getByLabelText("Platz 1, gleichauf")).toHaveTextContent("=1");
  });
});

describe("Top 10 und eigener Platz", () => {
  const many = (meAt: number) =>
    rankLeaderboard(
      Array.from({ length: 13 }, (_, i) =>
        E(String.fromCharCode(65 + i), 1300 - i * 100, i === meAt),
      ),
    );

  it(`zeigt höchstens ${VISIBLE_ROWS} Einträge; eigener Eintrag dahinter folgt abgesetzt`, () => {
    render(<RankList entries={many(11)} />);
    const r = rows();
    expect(r).toHaveLength(VISIBLE_ROWS + 1);
    const last = r.at(-1)!;
    expect(last).toHaveAttribute("data-separated", "true");
    expect(last).toHaveAttribute("data-me", "true");
    expect(within(last).getByText("Test L (du)")).toBeInTheDocument();
    expect(within(last).getByLabelText("Platz 12")).toBeInTheDocument();
  });

  it("eigener Eintrag in den Top 10: keine zusätzliche Zeile", () => {
    render(<RankList entries={many(4)} />);
    expect(rows()).toHaveLength(VISIBLE_ROWS);
    expect(document.querySelector("[data-separated]")).toBeNull();
  });

  it("Punkte mit Vorlesetext «Punkte», Schweizer Schreibweise", () => {
    render(<RankList entries={rankLeaderboard([E("a", 4380)])} />);
    const pts = rows()[0]!.querySelector(".home-lb-points")!;
    expect(pts).toHaveTextContent(`${(4380).toLocaleString("de-CH")}Punkte`);
    expect(within(pts as HTMLElement).getByText("Punkte")).toHaveClass("sr-only");
  });
});

describe("Vorlesetexte: Platz und Bewegung haben einen gültigen, zugänglichen Namen", () => {
  // Regression: aria-label auf einem rollenlosen <span> ist laut ARIA 1.2 unzulässig (Screenreader ignorieren es oft).
  // role="img" macht den Namen gültig; die sichtbaren Zeichen («=2», Pfeil + Zahl) bleiben unverändert.
  it("Platz, gleichauf, hoch, runter, unverändert – per Rolle und Name auffindbar", () => {
    const previous = rankLeaderboard([E("a", 300), E("b", 200), E("c", 100), E("d", 50)]);
    const current = [E("a", 300), E("b", 90), E("c", 400), E("d", 90), E("e", 10)];
    render(<RankList entries={withMovement(previous, current)} />);
    const r = rows();
    // c 400 (von 3 auf 1), a 300 (von 1 auf 2), b/d je 90 (=3), e neu
    expect(within(r[0]!).getByRole("img", { name: "Platz 1" })).toHaveTextContent("1.");
    expect(within(r[0]!).getByRole("img", { name: "2 Plätze hoch" })).toBeInTheDocument();
    expect(within(r[1]!).getByRole("img", { name: "1 Platz runter" })).toBeInTheDocument();
    expect(within(r[2]!).getByRole("img", { name: "Platz 3, gleichauf" })).toHaveTextContent("=3");
    expect(within(r[3]!).getByRole("img", { name: "Platz 3, gleichauf" })).toBeInTheDocument();
    expect(within(r[3]!).getByRole("img", { name: "1 Platz hoch" })).toBeInTheDocument();
    expect(within(r[4]!).getByText("Neu")).toBeInTheDocument();
  });

  it("unverändert hat einen Namen, obwohl nur ein Symbol sichtbar ist", () => {
    const prev = rankLeaderboard([E("a", 10)]);
    render(<RankList entries={withMovement(prev, [E("a", 10)])} />);
    expect(within(rows()[0]!).getByRole("img", { name: "unverändert" })).toBeInTheDocument();
  });
});

describe("Zustände ohne Datenquelle", () => {
  it("bald verfügbar: Titel, Erklärung, Hinweis zur zentralen Speicherung, dekoratives Podest; keine Liste", () => {
    render(<Leaderboard state={NO_LEADERBOARD} myPoints={null} />);
    expect(screen.getByRole("heading", { name: "Gesamtrangliste" })).toBeInTheDocument();
    expect(screen.getByText("Die Rangliste ist bald verfügbar")).toBeInTheDocument();
    expect(screen.getByText(/sobald die Punkte zentral gespeichert werden/)).toBeInTheDocument();
    expect(document.querySelector(".home-lb-ghost")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("list", { name: "Rangliste" })).toBeNull();
    expect(screen.queryByText(/Vorschau|Beispiel/)).toBeNull();
  });

  it("Fehlerzustand ohne dekoratives Podest", () => {
    render(<Leaderboard state={{ status: "error" }} myPoints={null} />);
    expect(screen.getByText("Gerade nicht erreichbar")).toBeInTheDocument();
    expect(document.querySelector(".home-lb-ghost")).toBeNull();
  });
});

describe("Entwicklungs-Vorschau mit Beispieldaten", () => {
  it("nur mit ?rangliste=vorschau auf einem lokalen Host", () => {
    expect(leaderboardPreview("", "localhost")).toBeNull();
    expect(leaderboardPreview("?rangliste=anders", "localhost")).toBeNull();
    expect(leaderboardPreview("?rangliste=vorschau", "example-tunnel.ngrok-free.dev")).toBeNull();
    expect(leaderboardPreview("?rangliste=vorschau", "example.com")).toBeNull();
    const s = leaderboardPreview("?rangliste=vorschau", "127.0.0.1");
    expect(s?.status).toBe("ready");
  });

  it("nur erfundene «Beispiel»-Namen, gereiht mit der bestehenden Logik (inkl. Gleichstand)", () => {
    const s = leaderboardPreview("?rangliste=vorschau", "localhost")!;
    if (s.status !== "ready") throw new Error("expected ready");
    expect(
      s.entries.every((e) => /^Beispiel [A-Z]$/.test(e.name) && e.id.startsWith("demo-")),
    ).toBe(true);
    expect(s.entries.map((e) => e.position)).toEqual(
      rankLeaderboard(
        s.entries.map(({ id, name, points, isMe }) => ({ id, name, points, isMe: isMe === true })),
      ).map((e) => e.position),
    );
    expect(s.entries.filter((e) => e.tied).length).toBeGreaterThanOrEqual(2);
  });

  it("deutlich markiert, eigene echte Punkte werden in der Vorschau nicht gezeigt", () => {
    const s = leaderboardPreview("?rangliste=vorschau", "localhost")!;
    render(<Leaderboard state={s} myPoints={1234} preview />);
    expect(screen.getByText("Vorschau · Beispieldaten")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Gesamtrangliste" })).toHaveAccessibleDescription(
      /erfundene Beispieldaten, keine echten Spielerinnen und Spieler/,
    );
    expect(screen.queryByText("Deine Ranglistenpunkte")).toBeNull();
  });
});

describe("home.css – Rangliste", () => {
  const css = readFileSync(resolve(__dirname, "../styles/home.css"), "utf8");
  it("reduzierte Bewegung: kein Einblenden der Zeilen, kein Puls", () => {
    const media = css
      .split("@media (prefers-reduced-motion: reduce)")
      .slice(1)
      .find((m) => /^\s*\{\s*\.home-lb-row/.test(m));
    expect(media).toMatch(/\.home-lb-row,\s*\.home-lb-skel\s*\{\s*animation:\s*none;/);
  });
  it("Medaillenfarbe kommt aus data-medal (Platz), Anordnung aus data-podium", () => {
    expect(css).toMatch(/\.home-lb-podium\[data-medal="1"\]/);
    expect(css).toMatch(/\.home-lb-podium\[data-podium="2"\]\s*\{\s*order:\s*1;/);
  });
});
