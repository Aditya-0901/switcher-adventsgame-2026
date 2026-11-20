/**
 * Anmelde-, Rückruf- und Abmelde-Logik der Shopify-Kundenanmeldung (nur Server). Arbeitet mit Standard-Request/-Response,
 * damit die Routen in src/routes/auth.*.tsx dünn bleiben und die Logik ohne Server testbar ist.
 *
 * Fehler an den Browser: nur ein kurzer Code in /start?auth_error=… (keine Details, keine Tokens). Fehlercodes:
 *   not_configured · unavailable · cancelled · invalid · failed · profile (Spielerprofil nicht lesbar)
 */
import { isLocalHost } from "@/lib/local-gate-bypass";
import { OAUTH_COOKIE } from "./cookies";
import { pkceChallenge, randomToken, timingSafeEqual } from "./crypto";
import { loadAuthConfig, type AuthConfig, type ConfigResult } from "./config.server";
import {
  AuthError,
  buildAuthorizeUrl,
  buildLogoutUrl,
  discover,
  exchangeCode,
  verifyIdToken,
  type FetchLike,
} from "./oidc.server";
import {
  normalizePlayerName,
  type PlayerProfile,
  type ProfileSaveError,
  type ProfileSaveResult,
} from "./profile";
import {
  ProfileError,
  buildStoredProfile,
  readCustomerProfile,
  writeCustomerProfile,
} from "./profile.server";
import { DEFAULT_RETURN_TO, safeReturnTo } from "./return-to";
import type { AuthStatus } from "./types";
import {
  LOCAL_BYPASS_ACCOUNT_TAG,
  OAUTH_TTL_MS,
  accountTag,
  clearOAuthCookie,
  clearOnboardingCookie,
  clearSessionCookie,
  hasOnboardingCookie,
  oauthCookie,
  onboardingCookie,
  onboardingTtlMs,
  readOAuthState,
  readOnboarding,
  readSession,
  sessionCookie,
} from "./session.server";

export interface AuthDeps {
  config: ConfigResult;
  fetch: FetchLike;
  now: () => number;
}

export const defaultDeps = (): AuthDeps => ({
  config: loadAuthConfig(),
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
});

export type AuthErrorCode =
  "not_configured" | "unavailable" | "cancelled" | "invalid" | "failed" | "profile";

/** Anfrage kommt von der eigenen Seite (Origin gegen APP_BASE_URL; ohne Origin: Sec-Fetch-Site). */
function isSameOrigin(request: Request, cfg: AuthConfig): boolean {
  const origin = request.headers.get("origin");
  return origin
    ? origin === new URL(cfg.appBaseUrl).origin
    : request.headers.get("sec-fetch-site") === "same-origin";
}

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

const startWith = (code: AuthErrorCode) => `/start?auth_error=${code}`;

function logIssue(where: string, code: string) {
  // nur Ort und Code – nie Tokens, Codes, E-Mail-Adressen oder Konfigurationswerte
  console.warn(`[auth] ${where}: ${code}`);
}

/**
 * Lokaler Testmodus (gleiche Regeln wie der bestehende Passwort-Testmodus): nur Dev-Server (`import.meta.env.DEV`, im
 * Produktions-Build fest false), VITE_LOCAL_GAME_BYPASS=true und Aufruf über einen lokalen Host. Über einen Tunnel oder
 * eine gehostete Vorschau ist er nie aktiv.
 */
export function localAuthBypass(request: Request): boolean {
  if (!import.meta.env.DEV) return false;
  const flag =
    import.meta.env.VITE_LOCAL_GAME_BYPASS ??
    (typeof process !== "undefined" ? process.env?.["VITE_LOCAL_GAME_BYPASS"] : undefined);
  if (flag !== "true") return false;
  try {
    return isLocalHost(new URL(request.url).hostname);
  } catch {
    return false;
  }
}

export async function handleLogin(request: Request, deps: AuthDeps): Promise<Response> {
  if (!deps.config.ok) {
    logIssue("login", "not_configured");
    return redirect(startWith("not_configured"));
  }
  const cfg = deps.config.config;
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get("returnTo"));
  let d;
  try {
    d = await discover(cfg.storeDomain, deps.fetch, deps.now());
  } catch {
    logIssue("login", "unavailable");
    return redirect(startWith("unavailable"));
  }
  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken();
  const cookie = await oauthCookie(
    { state, nonce, verifier, returnTo, exp: deps.now() + OAUTH_TTL_MS },
    cfg.sessionSecret,
  );
  const url = buildAuthorizeUrl(d, {
    clientId: cfg.clientId,
    redirectUri: cfg.redirectUri,
    state,
    nonce,
    codeChallenge: await pkceChallenge(verifier),
  });
  return redirect(url, [cookie]);
}

/**
 * Ziel nach erfolgreicher Anmeldung: immer die Startseite. Ein (geprüftes) Rücksprungziel reist als ?returnTo mit;
 * die Startseite zeigt einem neuen Kunden (kein Profil in Shopify) zuerst das Willkommensformular (Spielername,
 * Teilnahmebedingungen) und leitet danach – oder sofort, wenn das Profil schon besteht – zum Ziel weiter.
 */
export function afterLogin(returnTo: unknown): string {
  const target = safeReturnTo(returnTo);
  return target === DEFAULT_RETURN_TO
    ? DEFAULT_RETURN_TO
    : `${DEFAULT_RETURN_TO}?returnTo=${encodeURIComponent(target)}`;
}

export async function handleCallback(request: Request, deps: AuthDeps): Promise<Response> {
  // Anmeldevorgang ist in jedem Fall einmalig; ein altes Onboarding-Cookie gilt nach jedem Rückruf nicht mehr
  const clear = clearOAuthCookie();
  const clearOnboarding = clearOnboardingCookie();
  const fail = (code: AuthErrorCode) => {
    logIssue("callback", code);
    return redirect(startWith(code), [clear, clearOnboarding]);
  };
  if (!deps.config.ok) return fail("not_configured");
  const cfg: AuthConfig = deps.config.config;
  const params = new URL(request.url).searchParams;

  const error = params.get("error");
  if (error) return fail(error === "access_denied" ? "cancelled" : "failed");

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) return fail("invalid");

  const now = deps.now();
  const pending = await readOAuthState(request.headers.get("cookie"), cfg.sessionSecret, now);
  if (!pending || !timingSafeEqual(state, pending.state)) return fail("invalid");

  try {
    const d = await discover(cfg.storeDomain, deps.fetch, now);
    const tokens = await exchangeCode(
      d,
      {
        clientId: cfg.clientId,
        clientSecret: cfg.clientSecret,
        redirectUri: cfg.redirectUri,
        code,
        codeVerifier: pending.verifier,
      },
      deps.fetch,
    );
    const claims = await verifyIdToken(
      tokens.idToken,
      { issuer: d.issuer, clientId: cfg.clientId, nonce: pending.nonce, jwksUri: d.jwks_uri, now },
      deps.fetch,
    );
    // Spielerprofil aus Shopify (fail closed: ohne lesbares Profil keine Sitzung)
    const customer = await readCustomerProfile(d.graphql_api, tokens.accessToken, deps.fetch);
    const session = await sessionCookie(
      {
        v: 2,
        sub: claims.sub,
        name: customer.firstName,
        profile: customer.profile,
        idt: tokens.idToken,
        iat: now,
        exp: now + cfg.sessionMaxAge * 1000,
      },
      cfg.sessionSecret,
    );
    let onboarding = clearOnboarding;
    if (!customer.profile) {
      // neuer Spieler: Access-Token kurz verschlüsselt aufbewahren, um das Profil nach dem Formular zu speichern
      const ttl = onboardingTtlMs(tokens.expiresIn);
      if (ttl > 0)
        onboarding = await onboardingCookie(
          { v: 1, sub: claims.sub, at: tokens.accessToken, exp: now + ttl },
          cfg.sessionSecret,
          now,
        );
    }
    // Sonst wird das Access-Token hier verworfen; Refresh-Token werden nie aufbewahrt.
    return redirect(afterLogin(pending.returnTo), [clear, session, onboarding]);
  } catch (e) {
    if (e instanceof ProfileError)
      return fail(e.code === "unavailable" ? "unavailable" : "profile");
    return fail(e instanceof AuthError && e.code === "unavailable" ? "unavailable" : "failed");
  }
}

const PROFILE_BODY_MAX = 2048;

function jsonReply(status: number, body: ProfileSaveResult, cookies: string[] = []): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * POST /auth/profile – speichert das Willkommensformular (Spielername, Teilnahmebedingungen, Newsletter-Wunsch) im
 * Shopify-Kunden-Metafeld. Nur von der eigenen Seite, nur als JSON, nur mit gültiger Sitzung UND passendem,
 * unabgelaufenem Onboarding-Cookie. Erfolg erst, wenn Shopify das Profil bestätigt hat; dann neue Sitzung mit Profil,
 * Onboarding-Cookie sofort gelöscht. Bei Fehlern bleibt alles unverändert (kein Ersatz-Speichern im Browser).
 */
export async function handleProfileSave(request: Request, deps: AuthDeps): Promise<Response> {
  const fail = (status: number, error: ProfileSaveError, cookies: string[] = []) => {
    logIssue("profile", error);
    return jsonReply(status, { ok: false, error }, cookies);
  };
  if (request.method !== "POST")
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  if (!deps.config.ok) return fail(503, "not_configured");
  const cfg = deps.config.config;
  if (!isSameOrigin(request, cfg)) return fail(403, "forbidden");
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(type)) return fail(415, "invalid");

  const cookieHeader = request.headers.get("cookie");
  const clearOnboarding = hasOnboardingCookie(cookieHeader) ? [clearOnboardingCookie()] : [];
  const now = deps.now();
  const st = await readSession(cookieHeader, cfg.sessionSecret, now);
  if (st.status !== "valid") return fail(401, "session", clearOnboarding);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > PROFILE_BODY_MAX) return fail(413, "invalid");
    body = JSON.parse(text);
  } catch {
    return fail(400, "invalid");
  }
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const name = normalizePlayerName(b["name"]);
  if (!name || typeof b["newsletter"] !== "boolean" || b["terms"] !== true)
    return fail(400, "invalid");
  const input: PlayerProfile = { name, newsletter: b["newsletter"] };

  // Profil schon gespeichert (z. B. in einem anderen Tab): bestehendes Profil gilt, nichts wird überschrieben
  if (st.session.profile)
    return jsonReply(200, { ok: true, profile: st.session.profile }, clearOnboarding);

  const onboarding = await readOnboarding(cookieHeader, cfg.sessionSecret, now);
  if (!onboarding || !timingSafeEqual(onboarding.sub, st.session.sub))
    return fail(401, "onboarding_expired", clearOnboarding);

  try {
    const d = await discover(cfg.storeDomain, deps.fetch, now);
    // frisch lesen: Kunden-ID für ownerId und ob inzwischen (anderes Gerät/Tab) schon ein Profil existiert
    const current = await readCustomerProfile(d.graphql_api, onboarding.at, deps.fetch);
    const profile =
      current.profile ??
      (await writeCustomerProfile(
        d.graphql_api,
        onboarding.at,
        current.customerId,
        buildStoredProfile(input, now),
        current.digest,
        deps.fetch,
      ));
    const session = await sessionCookie({ ...st.session, profile }, cfg.sessionSecret, now);
    return jsonReply(200, { ok: true, profile }, [session, clearOnboardingCookie()]);
  } catch (e) {
    const code: ProfileSaveError =
      e instanceof ProfileError
        ? e.code
        : e instanceof AuthError && e.code === "unavailable"
          ? "unavailable"
          : "failed";
    // Onboarding-Cookie bleibt (erneuter Versuch innerhalb des Zeitfensters möglich), Sitzung unverändert
    return fail(code === "unavailable" ? 503 : 502, code);
  }
}

/** Abmeldung nur per POST von der eigenen Seite (Origin-Prüfung gegen APP_BASE_URL). */
export async function handleLogout(request: Request, deps: AuthDeps): Promise<Response> {
  if (request.method !== "POST")
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  const clear = [clearSessionCookie(), clearOnboardingCookie()];
  if (!deps.config.ok) return redirect("/start?auth=logged_out", clear);
  const cfg = deps.config.config;

  if (!isSameOrigin(request, cfg)) {
    logIssue("logout", "cross_origin");
    return new Response("Forbidden", { status: 403 });
  }

  const st = await readSession(request.headers.get("cookie"), cfg.sessionSecret, deps.now());
  const idToken = st.status === "valid" || st.status === "expired" ? st.session.idt : undefined;
  if (idToken) {
    try {
      const d = await discover(cfg.storeDomain, deps.fetch, deps.now());
      const url = buildLogoutUrl(d, idToken, cfg.postLogoutRedirectUri);
      if (url) return redirect(url, clear);
    } catch {
      logIssue("logout", "unavailable");
    }
  }
  return redirect("/start?auth=logged_out", clear);
}

/** Status für Seiten und den Spiele-Schutz. clearCookie: abgelaufenes/ungültiges Sitzungs-Cookie entfernen. */
export async function getAuthState(
  request: Request,
  deps: AuthDeps,
): Promise<{ status: AuthStatus; clearCookie: boolean }> {
  if (localAuthBypass(request))
    return {
      status: {
        configured: true,
        loggedIn: true,
        firstName: null,
        bypass: true,
        reason: null,
        accountTag: LOCAL_BYPASS_ACCOUNT_TAG,
        profile: null,
      },
      clearCookie: false,
    };
  if (!deps.config.ok)
    return {
      status: {
        configured: false,
        loggedIn: false,
        firstName: null,
        bypass: false,
        reason: "not_configured",
        accountTag: null,
        profile: null,
      },
      clearCookie: false,
    };
  const cfg = deps.config.config;
  const st = await readSession(request.headers.get("cookie"), cfg.sessionSecret, deps.now());
  if (st.status === "valid")
    return {
      status: {
        configured: true,
        loggedIn: true,
        firstName: st.session.name,
        bypass: false,
        reason: null,
        accountTag: await accountTag(cfg.sessionSecret, cfg.storeDomain, st.session.sub),
        profile: st.session.profile,
      },
      clearCookie: false,
    };
  return {
    status: {
      configured: true,
      loggedIn: false,
      firstName: null,
      bypass: false,
      reason: st.status === "expired" ? "expired" : "required",
      accountTag: null,
      profile: null,
    },
    clearCookie: st.status === "expired" || st.status === "invalid",
  };
}

export { OAUTH_COOKIE };
