/**
 * Lokaler Testmodus für den Passwortschutz (nur Entwicklung auf dem eigenen Rechner bzw. im eigenen WLAN).
 *
 * Aktiv nur, wenn ALLES zutrifft:
 *  1. Dev-Server (`import.meta.env.DEV`) – in Produktions-Builds ist DEV fest `false`, der Rest wird entfernt.
 *  2. `VITE_LOCAL_GAME_BYPASS` ist genau "true" – gehört in die nicht eingecheckte `.env.local` (`*.local` ist in .gitignore).
 *  3. Die Seite läuft auf einem lokalen Host (localhost, 127.x, ::1 oder privates Netz 10.x / 172.16–31.x / 192.168.x),
 *     damit gehostete Vorschauen im Dev-Modus (z. B. Editor-Vorschau, `vite build --mode development`) geschützt bleiben.
 *
 * Es wird kein Passwort gespeichert oder verglichen: Der normale Passwortschutz bleibt unverändert,
 * und der Testmodus setzt auch keine 30-Tage-Freischaltung (ohne Flag ist der Schutz sofort wieder da).
 */
declare global {
  interface ImportMetaEnv {
    readonly VITE_LOCAL_GAME_BYPASS?: string;
  }
}

const LOCAL_HOST =
  /^(localhost|127(\.\d{1,3}){3}|\[::1\]|::1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/;

export const isLocalHost = (hostname: string) => LOCAL_HOST.test(hostname);

export function localGateBypass(
  hostname = typeof location === "undefined" ? "" : location.hostname,
): boolean {
  // Direkte Zugriffe (nicht import.meta.env als Objekt), damit Vite im Build Konstanten einsetzt.
  if (!import.meta.env.DEV) return false;
  return import.meta.env.VITE_LOCAL_GAME_BYPASS === "true" && isLocalHost(hostname);
}
