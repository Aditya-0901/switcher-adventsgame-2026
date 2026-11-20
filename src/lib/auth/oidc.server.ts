/**
 * Shopify Customer Account API – OpenID-Connect-Teil (nur Server).
 * Endpunkte werden nicht fest eingetragen, sondern aus https://{shop}/.well-known/openid-configuration gelesen
 * (Shopify-Doku: liefert authorization_endpoint, token_endpoint, end_session_endpoint, jwks_uri, issuer) und gecacht.
 * Das id_token wird vollständig geprüft: Signatur (JWKS, RS256/ES256), iss, aud, exp, iat, nonce.
 */
import { b64urlDecode, timingSafeEqual } from "./crypto";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  end_session_endpoint?: string | undefined;
  jwks_uri: string;
  graphql_api?: string | undefined;
}

type RawDiscovery = Partial<Record<keyof Discovery, unknown>>;
type RawTokens = { access_token?: unknown; id_token?: unknown; expires_in?: unknown };
interface RawClaims {
  iss?: unknown;
  aud?: unknown;
  azp?: unknown;
  exp?: unknown;
  iat?: unknown;
  nonce?: unknown;
  sub?: unknown;
}

export const SCOPE = "openid email customer-account-api:full";
const UA = "advent-game-auth/1.0"; // Shopify verlangt einen User-Agent (sonst 403)
const TIMEOUT_MS = 8000;
export const USER_AGENT = UA;
export const REQUEST_TIMEOUT_MS = TIMEOUT_MS;
const CACHE_MS = 60 * 60 * 1000;

export class AuthError extends Error {
  constructor(public code: "unavailable" | "token" | "id_token") {
    super(code);
  }
}

const discoveryCache = new Map<string, { at: number; d: Discovery }>();
const jwksCache = new Map<string, { at: number; keys: JsonWebKey[] }>();
export function clearOidcCaches() {
  discoveryCache.clear();
  jwksCache.clear();
}

const isHttps = (v: unknown): v is string => {
  if (typeof v !== "string") return false;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};

async function getJson(fetchFn: FetchLike, url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetchFn(url, {
    ...init,
    headers: { "User-Agent": UA, Accept: "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new AuthError("unavailable");
  return res.json();
}

export async function discover(
  storeDomain: string,
  fetchFn: FetchLike,
  now = Date.now(),
): Promise<Discovery> {
  const hit = discoveryCache.get(storeDomain);
  if (hit && now - hit.at < CACHE_MS) return hit.d;
  let d: Discovery;
  try {
    const raw = (await getJson(
      fetchFn,
      `https://${storeDomain}/.well-known/openid-configuration`,
    )) as RawDiscovery;
    if (
      typeof raw.issuer !== "string" ||
      !isHttps(raw.authorization_endpoint) ||
      !isHttps(raw.token_endpoint) ||
      !isHttps(raw.jwks_uri)
    )
      throw new AuthError("unavailable");
    d = {
      issuer: raw.issuer,
      authorization_endpoint: raw.authorization_endpoint,
      token_endpoint: raw.token_endpoint,
      jwks_uri: raw.jwks_uri,
      end_session_endpoint: isHttps(raw.end_session_endpoint)
        ? raw.end_session_endpoint
        : undefined,
    };
  } catch {
    throw new AuthError("unavailable");
  }
  try {
    const api = (await getJson(
      fetchFn,
      `https://${storeDomain}/.well-known/customer-account-api`,
    )) as RawDiscovery;
    if (isHttps(api.graphql_api)) d.graphql_api = api.graphql_api;
  } catch {
    // ohne GraphQL-Endpunkt kein Spielerprofil: der Rückruf lehnt die Anmeldung dann ab (fail closed)
  }
  // nur vollständige Antworten cachen, damit ein kurzer Ausfall nicht eine Stunde lang jede Anmeldung blockiert
  if (d.graphql_api) discoveryCache.set(storeDomain, { at: now, d });
  return d;
}

export function buildAuthorizeUrl(
  d: Discovery,
  p: { clientId: string; redirectUri: string; state: string; nonce: string; codeChallenge: string },
): string {
  const u = new URL(d.authorization_endpoint);
  u.searchParams.set("scope", SCOPE);
  u.searchParams.set("client_id", p.clientId);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", p.redirectUri);
  u.searchParams.set("state", p.state);
  u.searchParams.set("nonce", p.nonce);
  u.searchParams.set("code_challenge", p.codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  return u.toString();
}

/** Tausch Code → Tokens. Vertraulicher Client: client_id:client_secret als Basic-Auth (Shopify-Doku), dazu der PKCE-Verifier. */
export async function exchangeCode(
  d: Discovery,
  p: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
  },
  fetchFn: FetchLike,
): Promise<{ accessToken: string; idToken: string; expiresIn: number | null }> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    code: p.code,
    code_verifier: p.codeVerifier,
  });
  let json: RawTokens;
  try {
    const res = await fetchFn(d.token_endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${p.clientId}:${p.clientSecret}`)}`,
        "User-Agent": UA,
        Accept: "application/json",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new AuthError("token");
    json = (await res.json()) as RawTokens;
  } catch {
    throw new AuthError("token");
  }
  if (typeof json.access_token !== "string" || typeof json.id_token !== "string")
    throw new AuthError("token");
  // Gültigkeit des Access-Tokens in Sekunden (begrenzt die Lebensdauer des Onboarding-Cookies); fehlt sie → null
  const expiresIn =
    typeof json.expires_in === "number" && Number.isFinite(json.expires_in) && json.expires_in > 0
      ? json.expires_in
      : null;
  return { accessToken: json.access_token, idToken: json.id_token, expiresIn };
}

async function jwks(
  uri: string,
  fetchFn: FetchLike,
  now: number,
  force: boolean,
): Promise<JsonWebKey[]> {
  const hit = jwksCache.get(uri);
  if (hit && !force && now - hit.at < CACHE_MS) return hit.keys;
  const raw = (await getJson(fetchFn, uri)) as { keys?: unknown };
  const keys = Array.isArray(raw.keys) ? (raw.keys as JsonWebKey[]) : [];
  jwksCache.set(uri, { at: now, keys });
  return keys;
}

const ALGS = {
  RS256: {
    kty: "RSA",
    importAlg: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    verifyAlg: { name: "RSASSA-PKCS1-v1_5" },
  },
  ES256: {
    kty: "EC",
    importAlg: { name: "ECDSA", namedCurve: "P-256" },
    verifyAlg: { name: "ECDSA", hash: "SHA-256" },
  },
} as const;

export interface IdClaims {
  sub: string;
  [k: string]: unknown;
}

export async function verifyIdToken(
  idToken: string,
  p: { issuer: string; clientId: string; nonce: string; jwksUri: string; now: number },
  fetchFn: FetchLike,
): Promise<IdClaims> {
  const fail = () => new AuthError("id_token");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw fail();
  let header: { alg?: string; kid?: string };
  let claims: RawClaims;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]!)));
    claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]!)));
  } catch {
    throw fail();
  }
  const alg = header.alg === "RS256" || header.alg === "ES256" ? ALGS[header.alg] : null;
  if (!alg) throw fail(); // auch «none» und HS* werden abgelehnt

  const pick = (keys: JsonWebKey[]) =>
    keys.find(
      (k) => k.kty === alg.kty && (!header.kid || (k as { kid?: string }).kid === header.kid),
    );
  let jwk: JsonWebKey | undefined;
  try {
    jwk =
      pick(await jwks(p.jwksUri, fetchFn, p.now, false)) ??
      pick(await jwks(p.jwksUri, fetchFn, p.now, true));
  } catch {
    throw fail();
  }
  if (!jwk) throw fail();
  const pub: JsonWebKey =
    alg.kty === "RSA"
      ? { kty: "RSA", n: jwk.n ?? "", e: jwk.e ?? "" }
      : { kty: "EC", crv: jwk.crv ?? "", x: jwk.x ?? "", y: jwk.y ?? "" };

  let valid = false;
  try {
    const key = await crypto.subtle.importKey("jwk", pub, alg.importAlg, false, ["verify"]);
    valid = await crypto.subtle.verify(
      alg.verifyAlg,
      key,
      b64urlDecode(parts[2]!),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
  } catch {
    valid = false;
  }
  if (!valid) throw fail();

  const nowS = Math.floor(p.now / 1000);
  const skew = 60;
  const aud = claims.aud;
  const audOk = aud === p.clientId || (Array.isArray(aud) && aud.includes(p.clientId));
  if (claims.iss !== p.issuer) throw fail();
  if (!audOk) throw fail();
  if (Array.isArray(aud) && aud.length > 1 && claims.azp !== p.clientId) throw fail();
  if (typeof claims.exp !== "number" || claims.exp < nowS - skew) throw fail();
  if (typeof claims.iat === "number" && claims.iat > nowS + skew) throw fail();
  if (typeof claims.nonce !== "string" || !timingSafeEqual(claims.nonce, p.nonce)) throw fail();
  if (typeof claims.sub !== "string" || !claims.sub) throw fail();
  return { ...claims, sub: claims.sub } as IdClaims;
}

export function buildLogoutUrl(
  d: Discovery,
  idToken: string,
  postLogoutRedirectUri: string,
): string | null {
  if (!d.end_session_endpoint) return null;
  const u = new URL(d.end_session_endpoint);
  u.searchParams.set("id_token_hint", idToken);
  u.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);
  return u.toString();
}
