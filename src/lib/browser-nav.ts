/**
 * Ganze Seitenwechsel der Startseite (Anmeldung starten; nach dem Willkommensformular bzw. mit bestehendem Profil
 * weiter zum angefragten Spiel). Eigene Funktionen, damit Tests sie ersetzen können – jsdom kann nicht navigieren.
 * Ziele kommen immer aus der festen Liste in src/lib/auth/return-to.ts bzw. sind die eigene Anmelde-Route.
 */

/** Neuer Eintrag im Verlauf (z. B. zur Shopify-Anmeldung). */
export const loadPage = (url: string) => window.location.assign(url);

/** Ersetzt die aktuelle Seite: «Zurück» führt nicht auf die weiterleitende Startseite zurück. */
export const replacePage = (url: string) => window.location.replace(url);
