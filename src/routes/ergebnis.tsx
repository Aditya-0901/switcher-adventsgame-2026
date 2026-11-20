/**
 * Layout-Route über den (eingefrorenen, unveränderten) Ergebnisseiten /ergebnis/<spiel>.
 * Die Ergebnisseite zeigt letzte Punktzahl, Bestleistung und Gutscheine aus dem lokalen Speicher – deshalb gilt hier
 * derselbe Anmelde-Schutz wie für die Spiele, und vor dem Rendern der Seite wird der Besitzer der lokalen Daten
 * geprüft (siehe src/routes/spiel.tsx und src/lib/account/local-cache.ts). Rendert sonst nur <Outlet />.
 */
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useAccountIsolation } from "@/lib/account/local-cache";
import { requireGameSession } from "@/lib/auth/game-guard";

export const Route = createFileRoute("/ergebnis")({
  beforeLoad: ({ location }) => requireGameSession(location.pathname),
  loader: ({ context }) => ({ accountTag: context.accountTag }),
  component: ErgebnisLayout,
});

function ErgebnisLayout() {
  useAccountIsolation(Route.useLoaderData().accountTag);
  return <Outlet />;
}
