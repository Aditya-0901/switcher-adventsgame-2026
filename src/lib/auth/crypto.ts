/**
 * Kryptografie-Hilfen für die Shopify-Anmeldung (nur Web Crypto: läuft im Cloudflare Worker, in Node und in Tests).
 * Enthält keine Geheimnisse; Schlüssel werden zur Laufzeit aus SESSION_SECRET abgeleitet.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(str: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error("bad base64url");
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Zufallswert für state, nonce und PKCE-Verifier (32 Byte = 43 Zeichen base64url, RFC 7636 erlaubt 43–128). */
export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64urlEncode(a);
}

/** PKCE S256: code_challenge = BASE64URL(SHA256(code_verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(verifier));
  return b64urlEncode(new Uint8Array(digest));
}

/** Vergleich ohne frühen Abbruch (gegen Zeitmessungs-Angriffe auf state/nonce). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function deriveKey(secret: string, purpose: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: enc.encode("switcher-advent-game"),
      info: enc.encode(purpose),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Kurzer, stabiler Kennwert (HMAC-SHA256, Schlüssel per HKDF aus dem Geheimnis und dem Zweck), base64url.
 * Ohne das Geheimnis lässt er sich weder berechnen noch auf die Eingabe zurückführen.
 */
export async function hmacTag(
  secret: string,
  purpose: string,
  data: string,
  bytes = 16,
): Promise<string> {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, [
    "deriveKey",
  ]);
  const key = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: enc.encode("switcher-advent-game"),
      info: enc.encode(purpose),
    },
    base,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return b64urlEncode(new Uint8Array(mac).slice(0, bytes));
}

/**
 * Verschlüsselt und authentisiert einen Wert (AES-256-GCM, Schlüssel per HKDF aus dem Geheimnis und dem Zweck).
 * Verschiedene Zwecke (Sitzung / Anmeldevorgang) ergeben verschiedene Schlüssel: ein Cookie passt nie an die andere Stelle.
 */
export async function seal(value: unknown, secret: string, purpose: string): Promise<string> {
  const key = await deriveKey(secret, purpose);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(purpose) },
    key,
    enc.encode(JSON.stringify(value)),
  );
  return `v1.${b64urlEncode(iv)}.${b64urlEncode(new Uint8Array(ct))}`;
}

/** Gegenstück zu seal; jede Veränderung, ein falsches Geheimnis oder ein falscher Zweck ergibt null. */
export async function unseal<T>(token: string, secret: string, purpose: string): Promise<T | null> {
  try {
    const [v, ivPart, ctPart, ...rest] = token.split(".");
    if (v !== "v1" || !ivPart || !ctPart || rest.length) return null;
    const key = await deriveKey(secret, purpose);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64urlDecode(ivPart), additionalData: enc.encode(purpose) },
      key,
      b64urlDecode(ctPart),
    );
    return JSON.parse(dec.decode(pt)) as T;
  } catch {
    return null;
  }
}
