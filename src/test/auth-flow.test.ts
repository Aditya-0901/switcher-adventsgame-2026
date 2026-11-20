/**
 * Shopify-Anmeldung, ganzer Ablauf gegen einen nachgebauten Anmeldeserver (auth-fixtures.ts):
 * Login-Start, Rückruf mit state-/PKCE-/id_token-Prüfung, Sitzung, Ablauf, Abmeldung, ungültige Rückrufe, lokaler Testmodus.
 * Ersetzt keinen Test gegen einen echten Shopify-Shop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAuthConfig } from "@/lib/auth/config.server";
import { OAUTH_COOKIE, ONBOARDING_COOKIE, SESSION_COOKIE } from "@/lib/auth/cookies";
import { pkceChallenge } from "@/lib/auth/crypto";
import {
  afterLogin,
  getAuthState,
  handleCallback,
  handleLogin,
  handleLogout,
  type AuthDeps,
} from "@/lib/auth/handlers.server";
import { clearOidcCaches } from "@/lib/auth/oidc.server";
import { LOCAL_BYPASS_ACCOUNT_TAG, accountTag } from "@/lib/auth/session.server";
import { isValidAccountTag } from "@/lib/account/local-cache";
import {
  ACCESS_TOKEN,
  CUSTOMER_ID,
  ISSUER,
  VALID_ENV,
  mockShopify,
  nextCookieHeader,
  type MockOptions,
} from "./auth-fixtures";

const APP = VALID_ENV.APP_BASE_URL;
const T0 = Date.now();
const DAY = 24 * 3600 * 1000;

let now = T0;
const deps = (
  shop: { fetch: AuthDeps["fetch"] },
  env: Record<string, string> = VALID_ENV,
): AuthDeps => ({
  config: loadAuthConfig(env),
  fetch: shop.fetch,
  now: () => now,
});
const get = (path: string, cookie = "") =>
  new Request(`${APP}${path}`, { headers: cookie ? { cookie } : {} });
const loc = (res: Response) => res.headers.get("location") ?? "";
const setCookies = (res: Response) => res.headers.getSetCookie();

/** Ganze Anmeldung: Start → (Kunde meldet sich bei «Shopify» an) → Rückruf. */
async function signIn(opts: MockOptions = {}, returnTo = "/start") {
  const shop = await mockShopify(opts);
  const d = deps(shop);
  const login = await handleLogin(get(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`), d);
  const cookie = nextCookieHeader(login);
  const callbackUrl = shop.authorize(loc(login));
  const callback = await handleCallback(new Request(callbackUrl, { headers: { cookie } }), d);
  return {
    shop,
    d,
    login,
    callback,
    authorizeUrl: loc(login),
    cookie: nextCookieHeader(callback, cookie),
  };
}

beforeEach(() => {
  now = T0;
  clearOidcCaches();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Login-Start", () => {
  it("leitet zu Shopify mit code-Flow, Scope, state, nonce und PKCE S256; Anmeldevorgang im verschlüsselten Cookie", async () => {
    const shop = await mockShopify();
    const res = await handleLogin(get("/auth/login?returnTo=/spiel/bescherung"), deps(shop));
    expect(res.status).toBe(302);
    const u = new URL(loc(res));
    expect(u.origin + u.pathname).toBe("https://shopify.test/oauth/authorize");
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("client_id")).toBe("client-123");
    expect(u.searchParams.get("scope")).toBe("openid email customer-account-api:full");
    expect(u.searchParams.get("redirect_uri")).toBe(`${APP}/auth/callback`);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    expect(u.searchParams.get("nonce")).toMatch(/^[\w-]{43}$/);
    expect(u.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(loc(res)).not.toContain("secret");
    const [c] = setCookies(res);
    expect(c).toMatch(new RegExp(`^${OAUTH_COOKIE}=v1\\.`));
    expect(c).toContain("Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax");
    expect(c).not.toContain(u.searchParams.get("state")!); // state/verifier nur verschlüsselt
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("nicht eingerichtet → zurück zur Startseite mit Hinweis, keine Anfrage an Shopify", async () => {
    const shop = await mockShopify();
    const spy = vi.fn(shop.fetch);
    const res = await handleLogin(get("/auth/login"), { ...deps(shop, {}), fetch: spy });
    expect(loc(res)).toBe("/start?auth_error=not_configured");
    expect(spy).not.toHaveBeenCalled();
  });

  it("Shopify nicht erreichbar → unavailable", async () => {
    const shop = await mockShopify({ discoveryDown: true });
    expect(loc(await handleLogin(get("/auth/login"), deps(shop)))).toBe(
      "/start?auth_error=unavailable",
    );
  });
});

describe("Rückruf (Callback) und Sitzung", () => {
  it("bestehender oder neuer Kunde: Code-Tausch auf dem Server, Sitzung gesetzt, zurück zum Spiel", async () => {
    const { callback, cookie, shop, d, authorizeUrl } = await signIn({}, "/spiel/bescherung");
    expect(callback.status).toBe(302);
    // erst zur Startseite (Willkommensformular beim Erstbesuch), das Spiel reist als returnTo mit
    expect(loc(callback)).toBe("/start?returnTo=%2Fspiel%2Fbescherung");
    const sc = setCookies(callback);
    expect(sc.find((c) => c.startsWith(`${OAUTH_COOKIE}=`))).toContain("Max-Age=0");
    const session = sc.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    expect(session).toContain("Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax");
    // Tokens und Kunden-ID verlassen den Server nicht lesbar
    for (const secret of [
      ACCESS_TOKEN,
      "shcrt_test",
      "gid://shopify/Customer/42",
      "Anna",
      VALID_ENV.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET,
    ])
      expect(sc.join(" ") + loc(callback)).not.toContain(secret);
    // vertraulicher Client: Basic-Auth + PKCE-Verifier, dessen S256 der gesendeten code_challenge entspricht
    const call = shop.tokenCalls[0]!;
    expect(call.auth).toBe(`Basic ${btoa("client-123:secret-xyz-not-real")}`);
    expect(await pkceChallenge(call.form.get("code_verifier")!)).toBe(
      new URL(authorizeUrl).searchParams.get("code_challenge"),
    );

    const st = await getAuthState(get("/start", cookie), d);
    expect(st.status).toEqual({
      configured: true,
      loggedIn: true,
      firstName: "Anna",
      bypass: false,
      reason: null,
      accountTag: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      profile: null, // neuer Kunde: noch kein Spielerprofil in Shopify
    });
  });

  it("ungültiges Rücksprungziel wird ignoriert → /start", async () => {
    const { callback } = await signIn({}, "https://evil.example/phish");
    expect(loc(callback)).toBe("/start");
  });

  it("Customer Account API nicht erreichbar → unavailable, keine Sitzung (Profil muss lesbar sein)", async () => {
    const { callback, cookie, d } = await signIn({ graphqlDown: true });
    expect(loc(callback)).toBe("/start?auth_error=unavailable");
    expect(
      setCookies(callback).some(
        (c) => c.startsWith(`${SESSION_COOKIE}=`) && !c.includes("Max-Age=0"),
      ),
    ).toBe(false);
    expect((await getAuthState(get("/start", cookie), d)).status.loggedIn).toBe(false);
  });

  it("ohne Vornamen bei Shopify → angemeldet, Vorname null", async () => {
    const shop = await mockShopify();
    shop.customers.get("42")!.firstName = null;
    const d = deps(shop);
    const login = await handleLogin(get("/auth/login"), d);
    const cookie = nextCookieHeader(login);
    const cb = await handleCallback(
      new Request(shop.authorize(loc(login)), { headers: { cookie } }),
      d,
    );
    expect(
      (await getAuthState(get("/start", nextCookieHeader(cb, cookie)), d)).status,
    ).toMatchObject({
      loggedIn: true,
      firstName: null,
    });
  });

  it("Sitzung läuft nach 7 Tagen ab → nicht angemeldet, Grund «expired», Cookie wird entfernt", async () => {
    const { cookie, d } = await signIn();
    now = T0 + 7 * DAY - 1000;
    expect((await getAuthState(get("/start", cookie), d)).status.loggedIn).toBe(true);
    now = T0 + 7 * DAY + 1000;
    const st = await getAuthState(get("/start", cookie), d);
    expect(st.status).toMatchObject({ loggedIn: false, reason: "expired" });
    expect(st.clearCookie).toBe(true);
  });

  it("verändertes, fremdes oder fehlendes Sitzungs-Cookie → nicht angemeldet", async () => {
    const { cookie, d } = await signIn();
    const tampered = cookie.replace(
      /(__Host-sw_session=v1\.[\w-]+\.)([\w-]{4})/,
      (_m, a, b) => a + (b === "AAAA" ? "BBBB" : "AAAA"),
    );
    expect((await getAuthState(get("/start", tampered), d)).status).toMatchObject({
      loggedIn: false,
      reason: "required",
    });
    const otherSecret = deps(
      { fetch: d.fetch },
      { ...VALID_ENV, SESSION_SECRET: "another-session-secret-0123456789-xyz" },
    );
    expect((await getAuthState(get("/start", cookie), otherSecret)).status.loggedIn).toBe(false);
    expect((await getAuthState(get("/start"), d)).status).toMatchObject({
      loggedIn: false,
      reason: "required",
    });
  });
});

describe("ungültige Rückrufe", () => {
  async function started(opts: MockOptions = {}) {
    const shop = await mockShopify(opts);
    const d = deps(shop);
    const login = await handleLogin(get("/auth/login"), d);
    return { shop, d, cookie: nextCookieHeader(login), callbackUrl: shop.authorize(loc(login)) };
  }
  const expectNoSession = (res: Response) =>
    expect(
      setCookies(res).some((c) => c.startsWith(`${SESSION_COOKIE}=`) && !c.includes("Max-Age=0")),
    ).toBe(false);

  it("falscher state → invalid, kein Code-Tausch", async () => {
    const { shop, d, cookie, callbackUrl } = await started();
    const bad = callbackUrl.replace(/state=[^&]+/, "state=forged");
    const res = await handleCallback(new Request(bad, { headers: { cookie } }), d);
    expect(loc(res)).toBe("/start?auth_error=invalid");
    expect(shop.tokenCalls).toHaveLength(0);
    expectNoSession(res);
  });

  it("ohne Anmeldevorgang-Cookie (z. B. fremder Link) → invalid", async () => {
    const { shop, d, callbackUrl } = await started();
    expect(loc(await handleCallback(new Request(callbackUrl), d))).toBe(
      "/start?auth_error=invalid",
    );
    expect(shop.tokenCalls).toHaveLength(0);
  });

  it("Anmeldevorgang älter als 10 Minuten → invalid", async () => {
    const { d, cookie, callbackUrl } = await started();
    now = T0 + 10 * 60 * 1000 + 1;
    expect(loc(await handleCallback(new Request(callbackUrl, { headers: { cookie } }), d))).toBe(
      "/start?auth_error=invalid",
    );
  });

  it("code oder state fehlt → invalid; Abbruch bei Shopify → cancelled; anderer Fehler → failed", async () => {
    const { d, cookie } = await started();
    const cb = (q: string) =>
      handleCallback(new Request(`${APP}/auth/callback${q}`, { headers: { cookie } }), d);
    expect(loc(await cb("?state=x"))).toBe("/start?auth_error=invalid");
    expect(loc(await cb("?code=x"))).toBe("/start?auth_error=invalid");
    expect(loc(await cb("?error=access_denied&state=x"))).toBe("/start?auth_error=cancelled");
    expect(loc(await cb("?error=server_error"))).toBe("/start?auth_error=failed");
  });

  it("PKCE: fremder Code mit eigenem Anmeldevorgang (Code-Injektion) → Shopify lehnt ab → failed", async () => {
    const shop = await mockShopify();
    const d = deps(shop);
    const victimLogin = await handleLogin(get("/auth/login"), d);
    const stolenCode = new URL(shop.authorize(loc(victimLogin))).searchParams.get("code")!;
    const attackerLogin = await handleLogin(get("/auth/login"), d);
    const attackerState = new URL(loc(attackerLogin)).searchParams.get("state")!;
    const res = await handleCallback(
      new Request(`${APP}/auth/callback?code=${stolenCode}&state=${attackerState}`, {
        headers: { cookie: nextCookieHeader(attackerLogin) },
      }),
      d,
    );
    expect(loc(res)).toBe("/start?auth_error=failed");
    expectNoSession(res);
  });

  it("derselbe Code zweimal → zweites Mal failed", async () => {
    const { d, cookie, callbackUrl } = await started();
    const first = await handleCallback(new Request(callbackUrl, { headers: { cookie } }), d);
    expect(loc(first)).toBe("/start");
    const again = await handleCallback(new Request(callbackUrl, { headers: { cookie } }), d);
    expect(loc(again)).toBe("/start?auth_error=failed");
  });

  const tokenCases: [string, MockOptions][] = [
    ["falsche nonce", { claims: (c) => ({ ...c, nonce: "other" }) }],
    ["fremde aud", { claims: (c) => ({ ...c, aud: "someone-else" }) }],
    ["fremder iss", { claims: (c) => ({ ...c, iss: "https://evil.test" }) }],
    ["abgelaufen", { claims: (c) => ({ ...c, exp: Math.floor(Date.now() / 1000) - 3600 }) }],
    ["ohne sub", { claims: ({ sub: _s, ...c }) => c }],
    ["fremder Schlüssel", { foreignKey: true }],
    ["alg none", { unsigned: true }],
  ];
  it.each(tokenCases)("id_token %s → failed, keine Sitzung", async (_name, opts) => {
    const { d, cookie, callbackUrl } = await started(opts);
    const res = await handleCallback(new Request(callbackUrl, { headers: { cookie } }), d);
    expect(loc(res)).toBe("/start?auth_error=failed");
    expectNoSession(res);
  });

  it("nicht eingerichtet → not_configured", async () => {
    const { callbackUrl, cookie, shop } = await started();
    const res = await handleCallback(
      new Request(callbackUrl, { headers: { cookie } }),
      deps(shop, {}),
    );
    expect(loc(res)).toBe("/start?auth_error=not_configured");
  });

  it("Prüfung der Test-Annahmen: Aussteller des Mock-Servers", () =>
    expect(ISSUER).toMatch(/^https:/));
});

describe("Abmeldung", () => {
  const post = (cookie: string, origin: string | null) =>
    new Request(`${APP}/auth/logout`, {
      method: "POST",
      headers: { cookie, ...(origin ? { origin } : {}) },
    });

  it("löscht die Sitzung und meldet bei Shopify ab (id_token_hint, Rücksprung zur Startseite)", async () => {
    const { cookie, d, shop } = await signIn();
    const res = await handleLogout(post(cookie, APP), d);
    expect(res.status).toBe(302);
    const u = new URL(loc(res));
    expect(u.origin + u.pathname).toBe("https://shopify.test/logout");
    expect(u.searchParams.get("id_token_hint")).toBe(shop.idToken());
    expect(u.searchParams.get("post_logout_redirect_uri")).toBe(`${APP}/start`);
    expect(setCookies(res)).toEqual([
      `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`,
      `${ONBOARDING_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`,
    ]);
    expect(
      (await getAuthState(get("/start", nextCookieHeader(res, cookie)), d)).status.loggedIn,
    ).toBe(false);
  });

  it("von fremder Seite → 403, Sitzung bleibt", async () => {
    const { cookie, d } = await signIn();
    const res = await handleLogout(post(cookie, "https://evil.example"), d);
    expect(res.status).toBe(403);
    expect(setCookies(res)).toHaveLength(0);
  });

  it("ohne Sitzung → Startseite «abgemeldet»; GET → 405", async () => {
    const shop = await mockShopify();
    expect(loc(await handleLogout(post("", APP), deps(shop)))).toBe("/start?auth=logged_out");
    expect((await handleLogout(get("/auth/logout"), deps(shop))).status).toBe(405);
  });
});

describe("lokaler Testmodus (nur Dev-Server, Flag, lokaler Host)", () => {
  it("aktiv nur mit Flag und nur auf lokalem Host", async () => {
    const d = deps(await mockShopify(), {});
    const local = new Request("http://127.0.0.1:5199/spiel/tauchgang");
    expect((await getAuthState(local, d)).status).toMatchObject({
      loggedIn: false,
      reason: "not_configured",
    });
    vi.stubEnv("VITE_LOCAL_GAME_BYPASS", "true");
    expect((await getAuthState(local, d)).status).toMatchObject({ loggedIn: true, bypass: true });
    expect(
      (await getAuthState(new Request("https://tunnel.example/spiel/tauchgang"), d)).status
        .loggedIn,
    ).toBe(false);
  });
});

describe("Kontokennwert (accountTag) für die Trennung lokaler Spieldaten", () => {
  const tagOf = async (cookie: string, d: AuthDeps) =>
    (await getAuthState(get("/start", cookie), d)).status.accountTag;

  it("gleiches Konto → gleicher Kennwert bei jeder Anmeldung; enthält die Kunden-ID nicht", async () => {
    const first = await signIn();
    const second = await signIn();
    const a1 = await tagOf(first.cookie, first.d);
    const a2 = await tagOf(second.cookie, second.d);
    expect(a1).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(isValidAccountTag(a1)).toBe(true);
    expect(a2).toBe(a1);
    expect(a1).not.toContain("42");
    expect(a1).not.toContain("Customer");
    expect(a1).toBe(
      await accountTag(VALID_ENV.SESSION_SECRET, VALID_ENV.SHOPIFY_STORE_DOMAIN, CUSTOMER_ID),
    );
  });

  it("anderes Konto, anderer Shop oder anderes Geheimnis → anderer Kennwert", async () => {
    const a = await signIn();
    const b = await signIn({ claims: (c) => ({ ...c, sub: "gid://shopify/Customer/43" }) });
    const tagA = await tagOf(a.cookie, a.d);
    expect(await tagOf(b.cookie, b.d)).not.toBe(tagA);
    const S = VALID_ENV.SESSION_SECRET;
    expect(await accountTag(S, "other-store.myshopify.com", CUSTOMER_ID)).not.toBe(tagA);
    expect(await accountTag(`${S}-rotated`, VALID_ENV.SHOPIFY_STORE_DOMAIN, CUSTOMER_ID)).not.toBe(
      tagA,
    );
  });

  it("nicht angemeldet, abgelaufen, manipuliert oder nicht eingerichtet → kein Kennwert", async () => {
    const { cookie, d } = await signIn();
    expect(await tagOf("", d)).toBeNull();
    expect(
      await tagOf(`${SESSION_COOKIE}=v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB`, d),
    ).toBeNull();
    now = T0 + 8 * DAY;
    expect(await tagOf(cookie, d)).toBeNull();
    expect(await tagOf(cookie, deps(await mockShopify(), {}))).toBeNull();
  });

  it("lokaler Testmodus: fester, gültiger Kennwert", async () => {
    vi.stubEnv("VITE_LOCAL_GAME_BYPASS", "true");
    const d = deps(await mockShopify(), {});
    const st = await getAuthState(new Request("http://127.0.0.1:5199/start"), d);
    expect(st.status.accountTag).toBe(LOCAL_BYPASS_ACCOUNT_TAG);
    expect(isValidAccountTag(LOCAL_BYPASS_ACCOUNT_TAG)).toBe(true);
  });
});

describe("nach der Anmeldung: Startseite mit Rücksprungziel (Willkommensformular beim Erstbesuch)", () => {
  const GAMES = ["tauchgang", "farbenlager", "geschenkturm", "bescherung"] as const;

  it.each(GAMES)(
    "Erstbesuch: Kunde öffnet /spiel/%s, meldet sich an → /start?returnTo=…",
    async (g) => {
      const { callback, cookie, d } = await signIn({}, `/spiel/${g}`);
      expect(loc(callback)).toBe(`/start?returnTo=%2Fspiel%2F${g}`);
      expect((await getAuthState(get("/start", cookie), d)).status.loggedIn).toBe(true);
    },
  );

  it("Ergebnisseite als Ziel bleibt erhalten; /start als Ziel ohne returnTo", () => {
    expect(afterLogin("/ergebnis/farbenlager")).toBe("/start?returnTo=%2Fergebnis%2Ffarbenlager");
    expect(afterLogin("/start")).toBe("/start");
  });

  it.each([
    [undefined],
    [null],
    [42],
    [""],
    ["https://evil.example/spiel/tauchgang"],
    ["//evil.example/x"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["/spiel/unbekannt"],
    ["/spiel/tauchgang?x=1"],
    ["/spiel/tauchgang/../../evil"],
    ["/start?returnTo=https://evil.example"],
  ])("ungültiges oder fehlendes Ziel %o → nur /start (kein Open Redirect)", (bad) => {
    expect(afterLogin(bad)).toBe("/start");
  });

  it("jedes Ziel bleibt auf der eigenen Seite: Pfad /start, returnTo aus der festen Liste", () => {
    for (const t of [
      ...GAMES.map((g) => `/spiel/${g}`),
      "/ergebnis/bescherung",
      "https://evil.example",
    ]) {
      const u = new URL(afterLogin(t), APP);
      expect(u.origin).toBe(new URL(APP).origin);
      expect(u.pathname).toBe("/start");
      const rt = u.searchParams.get("returnTo");
      if (rt !== null)
        expect(rt).toMatch(/^\/(spiel|ergebnis)\/(tauchgang|farbenlager|geschenkturm|bescherung)$/);
    }
  });
});
