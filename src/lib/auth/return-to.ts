/**
 * Rücksprungziel nach der Anmeldung: nur eine feste Liste eigener Seiten (keine fremden Adressen, keine Query-Strings) –
 * verhindert, dass jemand die Anmeldung als Weiterleitung auf eine fremde Seite missbraucht («Open Redirect»).
 */
const ALLOWED = [
  /^\/start$/,
  /^\/spiel\/(tauchgang|farbenlager|geschenkturm|bescherung)$/,
  /^\/ergebnis\/(tauchgang|farbenlager|geschenkturm|bescherung)$/,
];

export const DEFAULT_RETURN_TO = "/start";

export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || value.length > 64) return DEFAULT_RETURN_TO;
  return ALLOWED.some((re) => re.test(value)) ? value : DEFAULT_RETURN_TO;
}
