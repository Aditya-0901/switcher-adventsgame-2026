/**
 * Zugangsschutz für alle vier Spiele (/spiel/tauchgang, /spiel/farbenlager, /spiel/geschenkturm, /spiel/bescherung).
 * Diese Layout-Route ist die Elternroute der vier (eingefrorenen, unveränderten) Spielrouten. beforeLoad fragt den
 * Anmeldestatus per Server-Funktion ab – die Entscheidung fällt also auf dem Server: beim direkten Aufruf antwortet der
 * Server mit einer Weiterleitung zu /start, bei Navigation innerhalb der App liefert der Server «nicht angemeldet».
 *
 * Kontotrennung: der loader reicht den Kontokennwert weiter (Loader-Daten kommen beim ersten Seitenaufruf vom Server
 * mit, beforeLoad läuft dann im Browser nicht erneut). Die Layout-Komponente prüft damit den Besitzer der lokalen
 * Spieldaten, bevor das Spiel darunter gerendert wird. Rendert sonst nichts ausser dem Spiel (<Outlet />).
 */
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useAccountIsolation } from "@/lib/account/local-cache";
import { requireGameSession } from "@/lib/auth/game-guard";

export const Route = createFileRoute("/spiel")({
  beforeLoad: ({ location }) => requireGameSession(location.pathname),
  loader: ({ context }) => ({ accountTag: context.accountTag }),
  component: SpielLayout,
});

function SpielLayout() {
  useAccountIsolation(Route.useLoaderData().accountTag);
  return <Outlet />;
}
