/**
 * Sitzung, Anmeldevorgang und Onboarding als verschlüsselte, HttpOnly-Cookies (nur Server).
 * Die Sitzung enthält nur Kunden-ID (sub aus dem geprüften id_token), Vorname, das Spielerprofil aus Shopify, das
 * id_token für die Abmeldung und die Zeiten. Refresh-Token werden nie gespeichert; das Access-Token nur im
 * Onboarding-Cookie (siehe unten), solange ein neuer Kunde sein Profil noch nicht gespeichert hat.
 */
import {
  OAUTH_COOKIE,
  ONBOARDING_COOKIE,
  SESSION_COOKIE,
  clearCookie,
  parseCookies,
  serializeCookie,
} from "./cookies";
import { hmacTag, seal, unseal } from "./crypto";
import { isPlayerProfile, type PlayerProfile } from "./profile";

export interface SessionData {
  /** v2: mit Spielerprofil. Ältere v1-Sitzungen gelten als ungültig (einmal neu anmelden). */
  v: 2;
  sub: string;
  name: string | null;
  /** Spielerprofil aus dem Shopify-Metafeld; null = Willkommensformular noch nicht ausgefüllt */
  profile: PlayerProfile | null;
  /** id_token, nur für die Shopify-Abmeldung (id_token_hint); fehlt, wenn das Cookie sonst zu gross würde */
  idt?: string;
  iat: number; // ms
  exp: number; // ms
}

export interface OAuthState {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  exp: number; // ms
}

const SESSION_PURPOSE = "sw-session-v1";
const OAUTH_PURPOSE = "sw-oauth-state-v1";
export const OAUTH_TTL_MS = 10 * 60 * 1000;
/** Browser akzeptieren ~4096 Byte pro Cookie inkl. Name und Attribute. */
const MAX_COOKIE_VALUE = 3800;

/** now: beim erneuten Ausstellen (Profil gespeichert) läuft das Cookie trotzdem zur ursprünglichen Zeit ab. */
export async function sessionCookie(
  data: SessionData,
  secret: string,
  now: number = data.iat,
): Promise<string> {
  let value = await seal(data, secret, SESSION_PURPOSE);
  if (value.length > MAX_COOKIE_VALUE && data.idt) {
    const { idt: _dropped, ...rest } = data;
    value = await seal(rest, secret, SESSION_PURPOSE);
  }
  return serializeCookie(SESSION_COOKIE, value, Math.ceil((data.exp - now) / 1000));
}

export type SessionState =
  | { status: "valid"; session: SessionData }
  | { status: "expired"; session: SessionData }
  | { status: "invalid" }
  | { status: "none" };

export async function readSession(
  cookieHeader: string | null,
  secret: string,
  now: number,
): Promise<SessionState> {
  const raw = parseCookies(cookieHeader)[SESSION_COOKIE];
  if (!raw) return { status: "none" };
  const s = await unseal<SessionData>(raw, secret, SESSION_PURPOSE);
  if (
    !s ||
    s.v !== 2 ||
    typeof s.sub !== "string" ||
    typeof s.exp !== "number" ||
    !(s.profile === null || isPlayerProfile(s.profile))
  )
    return { status: "invalid" };
  return s.exp > now ? { status: "valid", session: s } : { status: "expired", session: s };
}

export const clearSessionCookie = () => clearCookie(SESSION_COOKIE);

const ACCOUNT_TAG_PURPOSE = "sw-account-tag-v1";
/** Fester Kennwert des lokalen Testmodus (simulierte Anmeldung, nur Dev-Server auf lokalem Host). */
export const LOCAL_BYPASS_ACCOUNT_TAG = "local-test-mode-account";

/**
 * Kontokennwert für die Trennung lokaler Spieldaten: HMAC über Shop-Domain und Kunden-ID (sub), 128 Bit, base64url
 * (22 Zeichen). Gleiches Konto → gleicher Wert auf jedem Gerät; die Kunden-ID selbst erreicht den Browser nicht.
 * Ein neues SESSION_SECRET ergibt neue Werte (alle Geräte verwerfen dann ihre lokalen Spieldaten einmal).
 */
export const accountTag = (secret: string, storeDomain: string, sub: string) =>
  hmacTag(secret, ACCOUNT_TAG_PURPOSE, `${storeDomain}\n${sub}`);

export async function oauthCookie(st: OAuthState, secret: string): Promise<string> {
  return serializeCookie(OAUTH_COOKIE, await seal(st, secret, OAUTH_PURPOSE), OAUTH_TTL_MS / 1000);
}

export async function readOAuthState(cookieHeader: string | null, secret: string, now: number) {
  const raw = parseCookies(cookieHeader)[OAUTH_COOKIE];
  if (!raw) return null;
  const st = await unseal<OAuthState>(raw, secret, OAUTH_PURPOSE);
  if (
    !st ||
    typeof st.state !== "string" ||
    typeof st.verifier !== "string" ||
    typeof st.nonce !== "string"
  )
    return null;
  return st.exp > now ? st : null;
}

export const clearOAuthCookie = () => clearCookie(OAUTH_COOKIE);

/**
 * Onboarding-Cookie: nur für einen neuen Kunden (noch kein Profil in Shopify), damit der Server nach dem
 * Willkommensformular das Profil mit dem Access-Token des Kunden in Shopify speichern kann.
 *  - AES-256-GCM, eigener Schlüssel (HKDF-Zweck «sw-onboarding-v1»), HttpOnly, Secure, __Host-, SameSite=Strict
 *  - Lebensdauer höchstens 15 Minuten und nie länger als das Access-Token (expires_in minus 60 s Reserve);
 *    das Ablaufdatum steht zusätzlich verschlüsselt im Inhalt und wird vom Server geprüft
 *  - an den Kunden gebunden (sub); passt die Sitzung nicht dazu, wird es abgelehnt
 *  - gelöscht nach erfolgreichem Speichern, bei jeder neuen Anmeldung (Rückruf) und beim Abmelden
 */
export interface OnboardingData {
  v: 1;
  sub: string;
  /** Access-Token der Customer Account API */
  at: string;
  exp: number; // ms
}

const ONBOARDING_PURPOSE = "sw-onboarding-v1";
export const ONBOARDING_MAX_MS = 15 * 60 * 1000;
const TOKEN_RESERVE_MS = 60 * 1000;
/** Kürzer lohnt sich nicht (Formular ausfüllen dauert); dann kein Cookie → Speichern verlangt neue Anmeldung. */
const ONBOARDING_MIN_MS = 60 * 1000;

/** Lebensdauer in ms (0 = kein Onboarding-Cookie setzen). */
export function onboardingTtlMs(expiresInSeconds: number | null): number {
  const tokenMs =
    expiresInSeconds === null ? ONBOARDING_MAX_MS : expiresInSeconds * 1000 - TOKEN_RESERVE_MS;
  const ttl = Math.floor(Math.min(ONBOARDING_MAX_MS, tokenMs) / 1000) * 1000;
  return ttl >= ONBOARDING_MIN_MS ? ttl : 0;
}

export async function onboardingCookie(
  data: OnboardingData,
  secret: string,
  now: number,
): Promise<string> {
  return serializeCookie(
    ONBOARDING_COOKIE,
    await seal(data, secret, ONBOARDING_PURPOSE),
    Math.floor((data.exp - now) / 1000),
    "Strict",
  );
}

export async function readOnboarding(
  cookieHeader: string | null,
  secret: string,
  now: number,
): Promise<OnboardingData | null> {
  const raw = parseCookies(cookieHeader)[ONBOARDING_COOKIE];
  if (!raw) return null;
  const o = await unseal<OnboardingData>(raw, secret, ONBOARDING_PURPOSE);
  if (
    !o ||
    o.v !== 1 ||
    typeof o.sub !== "string" ||
    typeof o.at !== "string" ||
    !o.at ||
    typeof o.exp !== "number"
  )
    return null;
  return o.exp > now ? o : null;
}

export const hasOnboardingCookie = (cookieHeader: string | null) =>
  ONBOARDING_COOKIE in parseCookies(cookieHeader);

export const clearOnboardingCookie = () => clearCookie(ONBOARDING_COOKIE, "Strict");
