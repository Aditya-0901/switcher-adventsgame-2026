/**
 * NUR ENTWICKLUNG: Design-Vorschau der Gesamtrangliste mit erfundenen Beispieldaten.
 *
 * Aktiv nur, wenn ALLES zutrifft:
 *  1. Dev-Server (`import.meta.env.DEV`) – im Produktions-Build ist DEV fest `false`; Vite entfernt den Rest.
 *  2. Lokaler Host (localhost, 127.x, ::1, privates Netz) – über einen Tunnel oder gehostet nie.
 *  3. Die Adresse enthält ausdrücklich `?rangliste=vorschau`.
 * Die Einträge heissen «Beispiel A …» und sind als «Vorschau · Beispieldaten» markiert (Leaderboard `preview`);
 * sie werden nie mit echten Kundendaten gemischt (eigene Punkte werden in der Vorschau nicht gezeigt).
 * Die Reihenfolge berechnet die bestehende, unveränderte Logik (rankLeaderboard / withMovement).
 */
import { isLocalHost } from "./local-gate-bypass";
import {
  rankLeaderboard,
  withMovement,
  type LeaderboardInput,
  type LeaderboardState,
} from "./leaderboard";

export function leaderboardPreview(
  search = typeof location === "undefined" ? "" : location.search,
  hostname = typeof location === "undefined" ? "" : location.hostname,
): LeaderboardState | null {
  // Direkte Zugriffe, damit Vite im Build Konstanten einsetzt und den Rest entfernt.
  if (!import.meta.env.DEV) return null;
  if (!isLocalHost(hostname)) return null;
  if (new URLSearchParams(search).get("rangliste") !== "vorschau") return null;
  // Beispieldaten erst HIER erzeugen (nach der DEV-Prüfung): so entfernt der Produktions-Build sie vollständig.
  const demo = (id: string, points: number, isMe = false): LeaderboardInput => ({
    id: `demo-${id}`,
    name: `Beispiel ${id}`,
    points,
    isMe,
  });
  // fiktiver früherer Stand – nur damit die Auf-/Abstiegs-Anzeige sichtbar wird
  const previous = [
    ["A", 4210],
    ["B", 3980],
    ["C", 3600],
    ["D", 3600],
    ["E", 3050],
    ["F", 2890],
    ["G", 2400],
    ["H", 2100],
    ["I", 1800],
    ["J", 1500],
    ["K", 900],
  ].map(([id, pts]) => demo(id as string, pts as number));
  const current = [
    ["A", 4380],
    ["B", 4105],
    ["C", 3720],
    ["D", 3720],
    ["E", 3010],
    ["F", 3140],
    ["G", 2460],
    ["H", 2100],
    ["I", 1990],
    ["J", 1620],
    ["K", 1210],
    ["L", 980],
    ["M", 640],
  ].map(([id, pts]) => demo(id as string, pts as number, id === "L"));
  return { status: "ready", entries: withMovement(rankLeaderboard(previous), current) };
}
