/**
 * Gesamtrangliste der Startseite. Zeigt nur echte Daten: Heute gibt es keine freigegebene Datenquelle, deshalb
 * erscheint der Zustand «bald verfügbar» – ohne erfundene Spieler. Die Darstellung für echte Einträge (Platz,
 * gleiche Plätze, Name, Punkte, Auf-/Abstieg) ist fertig und wird über `state` versorgt (src/lib/leaderboard.ts).
 * Angemeldet: darunter die eigenen Ranglistenpunkte aus den eigenen Bestleistungen (echte Daten dieses Kontos).
 */
import { ArrowDown, ArrowUp, Minus, Trophy } from "lucide-react";
import type { LeaderboardState, Movement, RankedEntry } from "@/lib/leaderboard";

const points = (n: number) => n.toLocaleString("de-CH");

export function Leaderboard({
  state,
  myPoints,
}: {
  state: LeaderboardState;
  /** eigene Ranglistenpunkte (angemeldet) oder null */
  myPoints: number | null;
}) {
  return (
    <section
      aria-labelledby="leaderboard-title"
      className="rounded-[28px] bg-sw-white p-6 shadow-[var(--home-shadow)] sm:p-8"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="leaderboard-title" className="text-2xl font-black">
            Gesamtrangliste
          </h2>
          <p className="mt-1 text-sm text-sw-black/65">Ranglistenpunkte aus allen vier Spielen</p>
        </div>
        <span
          aria-hidden="true"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sw-yellow"
        >
          <Trophy className="h-5 w-5" />
        </span>
      </div>

      <div className="mt-6">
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
            title="Gerade nicht erreichbar"
            text="Die Rangliste konnte nicht geladen werden. Bitte versuche es später noch einmal."
          />
        )}
        {state.status === "unavailable" && (
          <EmptyState
            title="Die Rangliste ist bald verfügbar"
            text="Hier erscheinen die besten Spielerinnen und Spieler aller vier Advente – mit Platz und Punkten."
          />
        )}
      </div>

      {myPoints !== null && (
        <div className="mt-5 flex items-center justify-between rounded-2xl bg-sw-yellow px-5 py-3.5">
          <span className="text-sm font-extrabold">Deine Ranglistenpunkte</span>
          <span className="text-lg font-black tabular-nums">{points(myPoints)}</span>
        </div>
      )}
    </section>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-sw-gray-light px-5 py-8 text-center">
      <p className="text-base font-extrabold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-sw-black/60">{text}</p>
    </div>
  );
}

function Skeleton() {
  return (
    <ul aria-busy="true" aria-label="Rangliste wird geladen" className="space-y-2">
      {[0, 1, 2].map((i) => (
        <li key={i} className="h-12 animate-pulse rounded-xl bg-muted" />
      ))}
    </ul>
  );
}

export function RankList({ entries }: { entries: RankedEntry[] }) {
  return (
    <ol className="space-y-1.5" aria-label="Rangliste">
      {entries.map((e) => (
        <li
          key={e.id}
          data-position={e.position}
          className={`grid grid-cols-[3rem_minmax(0,1fr)_auto_2.75rem] items-center gap-2 rounded-xl px-3 py-2.5 text-sm ${
            e.isMe ? "bg-sw-yellow font-extrabold" : "bg-muted"
          }`}
        >
          <span
            className="font-black tabular-nums"
            aria-label={e.tied ? `Platz ${e.position}, gleichauf` : `Platz ${e.position}`}
          >
            {e.tied ? `=${e.position}` : `${e.position}.`}
          </span>
          <span className="truncate">{e.isMe ? `${e.name} (du)` : e.name}</span>
          <span className="font-bold tabular-nums">{points(e.points)}</span>
          <MovementBadge m={e.movement} />
        </li>
      ))}
    </ol>
  );
}

function MovementBadge({ m }: { m: Movement }) {
  if (m.kind === "new")
    return (
      <span className="justify-self-end text-[11px] font-extrabold uppercase text-sw-green">
        Neu
      </span>
    );
  if (m.kind === "same")
    return (
      <span className="justify-self-end text-sw-gray" aria-label="unverändert">
        <Minus aria-hidden="true" className="h-4 w-4" />
      </span>
    );
  const up = m.kind === "up";
  const label = `${m.by} ${m.by === 1 ? "Platz" : "Plätze"} ${up ? "hoch" : "runter"}`;
  return (
    <span
      className={`inline-flex items-center justify-self-end gap-0.5 text-xs font-extrabold ${up ? "home-rank-up" : "home-rank-down"}`}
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
