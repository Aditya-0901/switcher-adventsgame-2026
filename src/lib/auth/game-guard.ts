/**
 * Entscheidung des Anmelde-Schutzes für die Spiele (src/routes/spiel.tsx) und die Ergebnisseiten
 * (src/routes/ergebnis.tsx). Fragt den Status per Server-Funktion ab:
 * nicht angemeldet → Weiterleitung zu /start mit Grund und Rücksprungziel;
 * angemeldet → Kontokennwert als Routen-Kontext (für die Trennung der lokalen Spieldaten).
 */
import { redirect } from "@tanstack/react-router";
import { getAuthStatus } from "./auth-fns";
import { safeReturnTo } from "./return-to";

export async function requireGameSession(pathname: string): Promise<{ accountTag: string | null }> {
  const status = await getAuthStatus();
  if (!status.loggedIn) {
    const reason = status.reason ?? "required";
    throw redirect({
      href: `/start?auth=${reason}&returnTo=${encodeURIComponent(safeReturnTo(pathname))}`,
    });
  }
  // «/spiel» bzw. «/ergebnis» allein oder unbekannte Unterseiten sind keine Seite
  if (safeReturnTo(pathname) !== pathname) throw redirect({ href: "/start" });
  return { accountTag: status.accountTag ?? null };
}
