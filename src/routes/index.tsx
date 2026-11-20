/**
 * Einstieg «/»: leitet immer auf die Startseite /start weiter. (Bis 20.11.2026 stand hier die Entwickler-Übersicht
 * des Prototyps mit direkten Links zu Spielen und Punktescreens.) Die Weiterleitung passiert in beforeLoad: beim
 * ersten Aufruf schon auf dem Server (HTTP 307, vorübergehend – nicht dauerhaft im Browser gespeichert), bei einer
 * Navigation im Browser ohne Zwischenseite und ohne Eintrag im Verlauf (Zurück führt nicht wieder auf «/»).
 * Suchparameter werden nicht übernommen: /start liest und prüft seine eigenen (auth, returnTo) selbst, und nichts im
 * Spiel verlinkt mit Parametern auf «/».
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/start", replace: true });
  },
});
