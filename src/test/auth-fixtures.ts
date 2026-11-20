/**
 * Testhilfen für die Shopify-Anmeldung: gültige Test-Konfiguration (keine echten Werte) und ein nachgebauter
 * Shopify-Anmeldeserver. Er signiert echte id_tokens (RS256), prüft Basic-Auth des vertraulichen Clients, PKCE (S256)
 * und lässt jeden Code nur einmal zu – wie ein OAuth-2.0/OpenID-Connect-Server. Dazu eine kleine Customer Account API:
 * mehrere Kunden (je eigenes Access-Token), Vorname und das Kunden-Metafeld custom.switcher_advent_profile mit
 * compareDigest – ein Token liest und schreibt nur das eigene Kundenkonto, und nur das in der Definition freigegebene
 * Metafeld (andere Namespace/Schlüssel: Lesen → null, Schreiben → ACCESS_DENIED, wie bei Shopify ohne Definition). Er ersetzt KEINEN Test gegen Shopify.
 */
import { b64urlEncode, pkceChallenge } from "@/lib/auth/crypto";

export const VALID_ENV = {
  SHOPIFY_STORE_DOMAIN: "test-store.myshopify.com",
  SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID: "client-123",
  SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET: "secret-xyz-not-real",
  SESSION_SECRET: "test-session-secret-0123456789-abcdefghij",
  APP_BASE_URL: "https://advent.test",
};

export const ISSUER = "https://shopify.test/authentication/1";
export const ACCESS_TOKEN = "shcat_test_access_token";
export const CUSTOMER_ID = "gid://shopify/Customer/42";

const enc = new TextEncoder();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function rsaKey() {
  return crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
}

export interface MockOptions {
  /** Änderungen am id_token (z. B. falsche nonce / aud / iss / exp) */
  claims?: (c: Record<string, unknown>) => Record<string, unknown>;
  /** mit einem fremden Schlüssel signieren */
  foreignKey?: boolean;
  /** alg=none statt Signatur */
  unsigned?: boolean;
  discoveryDown?: boolean;
  graphqlDown?: boolean;
  /** Customer Account API ohne Leserecht auf das Metafeld: errors ACCESS_DENIED neben Teildaten (metafield: null) */
  profileReadDenied?: boolean;
  /** metafieldsSet verweigert (errors ACCESS_DENIED), z. B. Definition ohne «Lesen und schreiben» */
  profileWriteDenied?: boolean;
  /** metafieldsSet liefert userErrors */
  profileWriteUserError?: boolean;
  /** expires_in der Token-Antwort; null = Feld fehlt */
  tokenExpiresIn?: number | null;
}

export interface MockCustomer {
  sub: string;
  id: string;
  firstName: string | null;
  token: string;
  profile: { value: string; digest: string } | null;
}

/**
 * Metafeld-Definition des Test-Shops – absichtlich als eigene Werte (nicht aus src/lib/auth/profile.ts importiert),
 * so wie sie im Shopify-Admin angelegt wurde: custom.switcher_advent_profile, JSON, Customer Account API Lesen+Schreiben.
 * Weicht der Code davon ab, findet er kein Profil bzw. das Schreiben wird verweigert → Tests schlagen fehl.
 */
export const PROFILE_NS = "custom";
export const PROFILE_K = "switcher_advent_profile";

/** Liest namespace/key aus `metafield(namespace: "…", key: "…")` der Anfrage (null, wenn nicht abgefragt). */
function requestedMetafield(query: string): { namespace: string; key: string } | null {
  const m = /metafield\(\s*namespace:\s*"([^"]*)"\s*,\s*key:\s*"([^"]*)"\s*\)/.exec(query);
  return m ? { namespace: m[1]!, key: m[2]! } : null;
}

/**
 * Jeder nachgebaute Server hat ein eigenes Schlüsselpaar und – wie ein echter Anbieter nach einem Schlüsselwechsel –
 * eine eigene Schlüssel-ID (kid). Mehrere Server in einem Test entsprechen so einer Schlüsselrotation bei Shopify:
 * unbekannte kid → JWKS wird neu geladen. Gleiche kid mit anderem Schlüssel gibt es bei echten Anbietern nicht.
 */
let keySeq = 0;

export async function mockShopify(opts: MockOptions = {}) {
  const kid = `k${++keySeq}`;
  const key = await rsaKey();
  const foreign = await rsaKey();
  const jwk = {
    ...(await crypto.subtle.exportKey("jwk", key.publicKey)),
    kid,
    alg: "RS256",
    use: "sig",
  };
  const codes = new Map<
    string,
    { nonce: string; challenge: string; redirectUri: string; used: boolean; customer: string }
  >();
  const tokenCalls: { auth: string | null; form: URLSearchParams }[] = [];
  const graphqlCalls: { token: string | null; query: string; variables: unknown }[] = [];
  let idToken = "";
  let digestSeq = 0;

  /** Kunden des Shops; «42» ist der bisherige Standardkunde (Anna, ACCESS_TOKEN). */
  const customers = new Map<string, MockCustomer>([
    [
      "42",
      { sub: CUSTOMER_ID, id: CUSTOMER_ID, firstName: "Anna", token: ACCESS_TOKEN, profile: null },
    ],
  ]);
  function addCustomer(key: string, firstName: string | null = null): MockCustomer {
    const c: MockCustomer = {
      sub: `gid://shopify/Customer/${key}`,
      id: `gid://shopify/Customer/${key}`,
      firstName,
      token: `shcat_test_customer_${key}_token`,
      profile: null,
    };
    customers.set(key, c);
    return c;
  }
  /** Metafeld direkt setzen (z. B. bestehendes oder kaputtes Profil) */
  function setProfileValue(key: string, value: string | null) {
    const c = customers.get(key)!;
    c.profile = value === null ? null : { value, digest: `digest-${++digestSeq}` };
  }
  const profileValue = (key: string) => customers.get(key)?.profile?.value ?? null;

  async function sign(claims: Record<string, unknown>) {
    if (opts.unsigned) {
      const h = b64urlEncode(enc.encode(JSON.stringify({ alg: "none" })));
      return `${h}.${b64urlEncode(enc.encode(JSON.stringify(claims)))}.`;
    }
    const h = b64urlEncode(enc.encode(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })));
    const p = b64urlEncode(enc.encode(JSON.stringify(claims)));
    const sig = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      (opts.foreignKey ? foreign : key).privateKey,
      enc.encode(`${h}.${p}`),
    );
    return `${h}.${p}.${b64urlEncode(new Uint8Array(sig))}`;
  }

  /** Spielt «Kunde meldet sich auf Shopifys Seite an»: liefert die Rücksprung-URL mit code und state. */
  function authorize(authorizeUrl: string, customer = "42") {
    if (!customers.has(customer)) throw new Error(`unbekannter Testkunde ${customer}`);
    const u = new URL(authorizeUrl);
    const code = `code-${codes.size + 1}`;
    codes.set(code, {
      nonce: u.searchParams.get("nonce")!,
      challenge: u.searchParams.get("code_challenge")!,
      redirectUri: u.searchParams.get("redirect_uri")!,
      used: false,
      customer,
    });
    return `${u.searchParams.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(u.searchParams.get("state")!)}`;
  }

  const fetchMock = async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    if (url.pathname === "/.well-known/openid-configuration")
      return opts.discoveryDown
        ? json({}, 503)
        : json({
            issuer: ISSUER,
            authorization_endpoint: "https://shopify.test/oauth/authorize",
            token_endpoint: "https://shopify.test/oauth/token",
            end_session_endpoint: "https://shopify.test/logout",
            jwks_uri: "https://shopify.test/.well-known/jwks.json",
          });
    if (url.pathname === "/.well-known/customer-account-api")
      return json({ graphql_api: "https://shopify.test/customer/api/2026-01/graphql" });
    if (url.pathname === "/.well-known/jwks.json") return json({ keys: [jwk] });
    if (url.pathname === "/oauth/token") {
      const form = new URLSearchParams(String(init?.body ?? ""));
      const auth = new Headers(init?.headers).get("authorization");
      tokenCalls.push({ auth, form });
      const expected = `Basic ${btoa(`${VALID_ENV.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID}:${VALID_ENV.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET}`)}`;
      if (auth !== expected) return json({ error: "invalid_client" }, 401);
      const c = codes.get(form.get("code") ?? "");
      if (
        !c ||
        c.used ||
        form.get("grant_type") !== "authorization_code" ||
        form.get("redirect_uri") !== c.redirectUri
      )
        return json({ error: "invalid_grant" }, 400);
      if ((await pkceChallenge(form.get("code_verifier") ?? "")) !== c.challenge)
        return json({ error: "invalid_grant" }, 400);
      c.used = true;
      const customer = customers.get(c.customer)!;
      const now = Math.floor(Date.now() / 1000);
      let claims: Record<string, unknown> = {
        iss: ISSUER,
        aud: VALID_ENV.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
        sub: customer.sub,
        nonce: c.nonce,
        iat: now,
        exp: now + 3600,
      };
      if (opts.claims) claims = opts.claims(claims);
      idToken = await sign(claims);
      const expiresIn = opts.tokenExpiresIn === undefined ? 3600 : opts.tokenExpiresIn;
      return json({
        access_token: customer.token,
        ...(expiresIn === null ? {} : { expires_in: expiresIn }),
        id_token: idToken,
        refresh_token: "shcrt_test",
      });
    }
    if (url.pathname.endsWith("/graphql")) {
      if (opts.graphqlDown) return json({}, 500);
      const token = new Headers(init?.headers).get("authorization");
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        query?: string;
        variables?: unknown;
      };
      graphqlCalls.push({ token, query: body.query ?? "", variables: body.variables });
      const customer = [...customers.values()].find((c) => c.token === token);
      if (!customer) return json({ errors: [{ message: "Unauthorized" }] }, 401);
      const denied = (field: string) => ({
        message: `Access denied for ${field} field.`,
        extensions: { code: "ACCESS_DENIED" },
      });
      if ((body.query ?? "").includes("metafieldsSet"))
        return json(setMetafield(customer, body.variables, denied));
      const asked = requestedMetafield(body.query ?? "");
      const defined = asked?.namespace === PROFILE_NS && asked.key === PROFILE_K;
      // nicht definiertes Metafeld: Shopify liefert null (kein Fehler) – genau der Fall, den ein falscher Name auslöst
      const mf = defined ? customer.profile : null;
      if (opts.profileReadDenied)
        return json({
          errors: [denied("metafield")],
          data: { customer: { id: customer.id, firstName: customer.firstName, metafield: null } },
        });
      return json({
        data: {
          customer: {
            id: customer.id,
            firstName: customer.firstName,
            metafield: mf ? { value: mf.value, compareDigest: mf.digest } : null,
          },
        },
      });
    }
    return json({ error: "not found" }, 404);
  };

  /** metafieldsSet wie Shopify: nur das eigene Kundenkonto, compareDigest null = nur neu anlegen, sonst Digest-Vergleich. */
  function setMetafield(
    customer: MockCustomer,
    variables: unknown,
    denied: (f: string) => Record<string, unknown>,
  ) {
    const deny = { errors: [denied("metafieldsSet")], data: { metafieldsSet: null } };
    if (opts.profileWriteDenied) return deny;
    const userError = (code: string) => ({
      data: {
        metafieldsSet: {
          metafields: [],
          userErrors: [{ field: ["metafields", "0"], message: code, code }],
        },
      },
    });
    if (opts.profileWriteUserError) return userError("INVALID_VALUE");
    const list = (variables as { metafields?: Record<string, unknown>[] } | undefined)?.metafields;
    const m = list?.[0];
    if (!m || list!.length !== 1) return userError("INVALID");
    if (m["ownerId"] !== customer.id) return deny; // fremdes Kundenkonto
    // ohne Definition mit Customer-Account-Schreibzugriff verweigert Shopify das Schreiben
    if (m["namespace"] !== PROFILE_NS || m["key"] !== PROFILE_K) return deny;
    if (m["type"] !== "json") return userError("INVALID_TYPE");
    try {
      JSON.parse(String(m["value"]));
    } catch {
      return userError("INVALID_VALUE");
    }
    const existing = customer.profile;
    const cd = m["compareDigest"];
    if (!("compareDigest" in m)) return userError("INVALID"); // unsere App sendet ihn immer
    if ((cd === null && existing) || (typeof cd === "string" && cd !== existing?.digest))
      return userError("STALE_OBJECT");
    customer.profile = { value: String(m["value"]), digest: `digest-${++digestSeq}` };
    return {
      data: {
        metafieldsSet: {
          metafields: [{ namespace: PROFILE_NS, key: PROFILE_K, value: customer.profile.value }],
          userErrors: [],
        },
      },
    };
  }

  return {
    fetch: fetchMock,
    authorize,
    tokenCalls,
    graphqlCalls,
    idToken: () => idToken,
    customers,
    addCustomer,
    setProfileValue,
    profileValue,
    /** Verhalten zur Laufzeit ändern (z. B. Schreiben erst nach der Anmeldung verweigern) */
    options: opts,
  };
}

/** Set-Cookie-Kopfzeilen einer Antwort → Cookie-Header für die nächste Anfrage (gelöschte Cookies fallen weg). */
export function nextCookieHeader(res: Response, previous = ""): string {
  const jar = new Map<string, string>();
  for (const part of previous
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const i = part.indexOf("=");
    jar.set(part.slice(0, i), part.slice(i + 1));
  }
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair!.indexOf("=");
    const name = pair!.slice(0, i);
    if (/Max-Age=0\b/.test(c)) jar.delete(name);
    else jar.set(name, pair!.slice(i + 1));
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}
