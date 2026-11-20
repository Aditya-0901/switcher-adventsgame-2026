/**
 * Konfiguration der Shopify-Anmeldung – nur auf dem Server (Dateiname *.server.ts: der Build verbietet den Import im Browser).
 * Werte kommen aus Umgebungsvariablen (Produktion: Lovable Secrets → process.env im Cloudflare Worker; lokal: Shell).
 * Fehlt etwas oder ist ein Platzhalter eingetragen, gilt die Anmeldung als «nicht eingerichtet»: Spiele bleiben gesperrt
 * (fail closed). Fehlermeldungen nennen nur Variablennamen, nie Werte.
 */
export interface AuthConfig {
  storeDomain: string;
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
  /** z. B. https://advent.example.ch – ohne Schrägstrich am Ende */
  appBaseUrl: string;
  sessionMaxAge: number;
  redirectUri: string;
  postLogoutRedirectUri: string;
}

export type ConfigResult = { ok: true; config: AuthConfig } | { ok: false; problems: string[] };

export const ENV = {
  storeDomain: "SHOPIFY_STORE_DOMAIN",
  clientId: "SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID",
  clientSecret: "SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET",
  sessionSecret: "SESSION_SECRET",
  appBaseUrl: "APP_BASE_URL",
  sessionMaxAge: "SESSION_MAX_AGE_SECONDS",
} as const;

const DEFAULT_MAX_AGE = 7 * 24 * 3600;
const PLACEHOLDER = /[<>]|replace[_-]?me|changeme|placeholder/i;

export function readEnv(): Record<string, string | undefined> {
  return typeof process !== "undefined" && process.env ? process.env : {};
}

/**
 * @param devServer nur auf dem Dev-Server true (import.meta.env.DEV): erlaubt dann zusätzlich http://localhost bzw.
 *   http://127.0.0.1 als APP_BASE_URL für lokale Tests. Im Produktions-Build ist DEV fest false → nur https.
 */
export function loadAuthConfig(
  env: Record<string, string | undefined> = readEnv(),
  devServer: boolean = import.meta.env.DEV,
): ConfigResult {
  const problems: string[] = [];
  const get = (name: string) => {
    const v = env[name]?.trim();
    if (!v) problems.push(`${name} fehlt`);
    else if (PLACEHOLDER.test(v)) problems.push(`${name} ist noch ein Platzhalter`);
    return v ?? "";
  };
  const storeDomain = get(ENV.storeDomain).toLowerCase();
  const clientId = get(ENV.clientId);
  const clientSecret = get(ENV.clientSecret);
  const sessionSecret = get(ENV.sessionSecret);
  const appBaseUrl = get(ENV.appBaseUrl).replace(/\/+$/, "");

  if (
    storeDomain &&
    !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(storeDomain)
  )
    problems.push(`${ENV.storeDomain} muss ein reiner Domainname sein (ohne https://)`);
  if (sessionSecret && sessionSecret.length < 32)
    problems.push(`${ENV.sessionSecret} braucht mindestens 32 Zeichen`);
  if (appBaseUrl) {
    try {
      const u = new URL(appBaseUrl);
      const localDev =
        devServer && u.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
      if ((u.protocol !== "https:" && !localDev) || u.pathname !== "/" || u.search || u.hash)
        problems.push(
          `${ENV.appBaseUrl} muss eine https-Adresse ohne Pfad sein (lokal im Dev-Server: http://127.0.0.1:Port)`,
        );
    } catch {
      problems.push(`${ENV.appBaseUrl} ist keine gültige Adresse`);
    }
  }
  const rawAge = env[ENV.sessionMaxAge]?.trim();
  const age = rawAge ? Number(rawAge) : DEFAULT_MAX_AGE;
  if (!Number.isFinite(age) || age < 300 || age > 30 * 24 * 3600)
    problems.push(`${ENV.sessionMaxAge} muss zwischen 300 und 2592000 Sekunden liegen`);

  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    config: {
      storeDomain,
      clientId,
      clientSecret,
      sessionSecret,
      appBaseUrl,
      sessionMaxAge: Math.floor(age),
      redirectUri: `${appBaseUrl}/auth/callback`,
      postLogoutRedirectUri: `${appBaseUrl}/start`,
    },
  };
}
