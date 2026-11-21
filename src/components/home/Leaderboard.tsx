/**
 * Gesamtrangliste der Startseite. Zeigt nur echte Daten: Heute gibt es keine freigegebene Datenquelle
 * (NO_LEADERBOARD), deshalb erscheint der Zustand «bald verfügbar» – ohne erfundene Spieler.
 *
 * Darstellung für echte Einträge (über `state`, geordnet von src/lib/leaderboard.ts – die Rangfolge wird hier NICHT
 * neu berechnet): Plätze 1–3 als Podest (Gold, Silber, Bronze; am Desktop optisch 2–1–3, im Vorlesetext und in der
 * DOM-Reihenfolge 1, 2, 3), danach eine Liste. Gleiche Punkte = gleicher Platz («=2»). Es werden höchstens
 * VISIBLE_ROWS Einträge gezeigt; liegt der eigene Eintrag dahinter, folgt er abgesetzt am Ende. (Anzahl ist ein
 * Darstellungsvorschlag – Entscheid des Auftraggebers offen, docs/leaderboard-logic.md.)
 *
 * `preview`: nur für die Entwicklungs-Vorschau mit Beispieldaten (src/lib/leaderboard-preview.ts) – dann deutlich als
 * «Vorschau · Beispieldaten» markiert und ohne eigene, echte Punkte.
 * Jeder veränderliche Text steht als einzelner String in einem eigenen Element (Browser-Übersetzung).
 * Platz- und Bewegungsanzeige tragen role="img" + aria-label: ein aria-label auf einem rollenlosen <span> ist laut
 * ARIA 1.2 unzulässig und wird von Screenreadern oft ignoriert («=2» würde als «gleich 2» vorgelesen).
 */
import { ArrowDown, ArrowUp, Minus, Trophy } from "lucide-react";
import type { CSSProperties } from "react";
import type { LeaderboardState, Movement, RankedEntry } from "@/lib/leaderboard";

/** Darstellungsvorschlag: Top 10 (PENDING CLIENT DECISION) */
export const VISIBLE_ROWS = 10;

const points = (n: number) => n.toLocaleString("de-CH");

export function Leaderboard({
  state,
  myPoints,
  preview = false,
}: {
  state: LeaderboardState;
  /** eigene Ranglistenpunkte (angemeldet) oder null */
  myPoints: number | null;
  /** Entwicklungs-Vorschau mit Beispieldaten (nie echte Spieler) */
  preview?: boolean;
}) {
  // Vorschau-Kennzeichnung nur im Dev-Build (im Produktions-Build entfernt, wie die Beispieldaten selbst)
  const isPreview = import.meta.env.DEV && preview;
  return (
    <section
      aria-labelledby="leaderboard-title"
      aria-describedby={isPreview ? "leaderboard-preview-note" : undefined}
      className="home-lb"
      data-preview={isPreview ? "true" : undefined}
    >
      <header className="home-lb-head">
        <span aria-hidden="true" className="home-lb-medallion">
          <Trophy className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id="leaderboard-title" className="home-lb-title">
            Gesamtrangliste
          </h2>
          <p className="home-lb-sub">Ranglistenpunkte aus allen vier Spielen</p>
        </div>
        {isPreview && <span className="home-lb-demo-badge">Vorschau · Beispieldaten</span>}
      </header>

      <div className="home-lb-body">
        {isPreview && (
          <p id="leaderboard-preview-note" className="home-lb-demo-note">
            Nur zur Ansicht des Designs: erfundene Beispieldaten, keine echten Spielerinnen und
            Spieler.
          </p>
        )}
        {state.status === "ready" && state.entries.length > 0 && (
          <RankList entries={state.entries} />
        )}
        {state.status === "ready" && state.entries.length === 0 && (
          <EmptyState
            title="Noch keine Einträge"
            text="Sobald die ersten Runden gespielt sind, erscheinen hier die Besten."
          />
        )}
        {state.status === "loading" && <Skeleton />}
        {state.status === "error" && (
          <EmptyState
            tone="error"
            title="Gerade nicht erreichbar"
            text="Die Rangliste konnte nicht geladen werden. Bitte versuche es später noch einmal."
          />
        )}
        {state.status === "unavailable" && (
          <EmptyState
            title="Die Rangliste ist bald verfügbar"
            text="Hier erscheinen die besten Spielerinnen und Spieler aller vier Advente – mit Platz und Punkten."
            note="Sie startet, sobald die Punkte zentral gespeichert werden. Bis dahin zählen deine Bestleistungen auf diesem Gerät."
          />
        )}
      </div>

      {myPoints !== null && !isPreview && (
        <div className="home-lb-mine">
          <span className="home-lb-mine-label">Deine Ranglistenpunkte</span>
          <span className="home-lb-mine-value">{points(myPoints)}</span>
        </div>
      )}
    </section>
  );
}

function EmptyState({
  title,
  text,
  note,
  tone = "info",
}: {
  title: string;
  text: string;
  note?: string;
  tone?: "info" | "error";
}) {
  return (
    <div className="home-lb-empty" data-tone={tone}>
      {tone === "info" && (
        <div aria-hidden="true" className="home-lb-ghost">
          <span className="home-lb-ghost-step" data-step="2">
            2
          </span>
          <span className="home-lb-ghost-step" data-step="1">
            1
          </span>
          <span className="home-lb-ghost-step" data-step="3">
            3
          </span>
        </div>
      )}
      <p className="home-lb-empty-title">{title}</p>
      <p className="home-lb-empty-text">{text}</p>
      {note && <p className="home-lb-empty-note">{note}</p>}
    </div>
  );
}

function Skeleton() {
  return (
    <ul aria-busy="true" aria-label="Rangliste wird geladen" className="home-lb-skeleton">
      {[0, 1, 2, 3, 4].map((i) => (
        <li key={i} className={i < 3 ? "home-lb-skel home-lb-skel-podium" : "home-lb-skel"} />
      ))}
    </ul>
  );
}

export function RankList({ entries }: { entries: RankedEntry[] }) {
  const top = entries.slice(0, VISIBLE_ROWS);
  const me = entries.find((e) => e.isMe);
  const meBelow = me && !top.includes(me) ? me : null;
  return (
    <ol className="home-lb-list" aria-label="Rangliste">
      {top.map((e, i) => (
        <Row key={e.id} e={e} index={i} podium={i < 3 ? i + 1 : 0} />
      ))}
      {meBelow && <Row key={meBelow.id} e={meBelow} index={top.length} podium={0} separated />}
    </ol>
  );
}

function Row({
  e,
  index,
  podium,
  separated = false,
}: {
  e: RankedEntry;
  index: number;
  podium: number;
  separated?: boolean;
}) {
  return (
    <li
      data-position={e.position}
      data-podium={podium || undefined}
      data-medal={podium && e.position <= 3 ? e.position : undefined}
      data-me={e.isMe ? "true" : undefined}
      data-separated={separated ? "true" : undefined}
      className={podium ? "home-lb-row home-lb-podium" : "home-lb-row"}
      style={{ "--i": index } as CSSProperties}
    >
      <span
        className="home-lb-pos"
        role="img"
        aria-label={e.tied ? `Platz ${e.position}, gleichauf` : `Platz ${e.position}`}
      >
        {e.tied ? `=${e.position}` : `${e.position}.`}
      </span>
      <span className="home-lb-name">{e.isMe ? `${e.name} (du)` : e.name}</span>
      <span className="home-lb-points">
        <span>{points(e.points)}</span>
        <span className="sr-only">Punkte</span>
      </span>
      <MovementBadge m={e.movement} />
    </li>
  );
}

function MovementBadge({ m }: { m: Movement }) {
  if (m.kind === "new") return <span className="home-lb-move home-lb-new">Neu</span>;
  if (m.kind === "same")
    return (
      <span className="home-lb-move home-lb-same" role="img" aria-label="unverändert">
        <Minus aria-hidden="true" className="h-4 w-4" />
      </span>
    );
  const up = m.kind === "up";
  const label = `${m.by} ${m.by === 1 ? "Platz" : "Plätze"} ${up ? "hoch" : "runter"}`;
  return (
    <span
      className={`home-lb-move ${up ? "home-rank-up" : "home-rank-down"}`}
      role="img"
      aria-label={label}
    >
      {up ? (
        <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
      ) : (
        <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
      )}
      <span aria-hidden="true">{String(m.by)}</span>
    </span>
  );
}
