/**
 * VORÜBERGEHENDER Schalter für Tests über einen geschützten Tunnel (nur Server; *.server.ts kann nicht in den Browser
 * gelangen): TEMP_DEPLOY_DISABLE_PASSWORD_GATE=true blendet ausschliesslich den Switcher-Passwortbildschirm
 * (src/components/PasswordGate.tsx) aus. Shopify-Anmeldung, Sitzung, Spiele-Schutz und Kontotrennung lesen diesen
 * Schalter nicht und bleiben unverändert. Fehlt die Variable oder hat sie einen anderen Wert als genau "true",
 * erscheint der Passwortbildschirm wie bisher. Nie in Lovable Secrets der Produktion setzen; nach dem Test entfernen.
 */
export const PASSWORD_GATE_ENV = "TEMP_DEPLOY_DISABLE_PASSWORD_GATE";

let warned = false;

function readEnv(): Record<string, string | undefined> {
  return typeof process !== "undefined" && process.env ? process.env : {};
}

export function passwordGateDisabled(env: Record<string, string | undefined> = readEnv()): boolean {
  const on = env[PASSWORD_GATE_ENV]?.trim() === "true";
  if (on && !warned) {
    warned = true;
    console.warn(
      `[gate] ${PASSWORD_GATE_ENV}=true: Switcher-Passwortbildschirm ist ausgeschaltet (nur für Tests, danach entfernen)`,
    );
  }
  return on;
}
