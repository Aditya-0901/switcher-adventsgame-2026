/**
 * Spielerprofil im Shopify-Kunden-Metafeld custom.switcher_advent_profile – ganzer Ablauf gegen den nachgebauten Shop
 * (auth-fixtures.ts): Anmeldung liest das Profil, das Willkommensformular speichert es über POST /auth/profile mit dem
 * kurzlebigen Onboarding-Cookie.
 *
 * Regression (Test mit echtem Shopify am 19.11.2026): neuer Kunde → «Whaler2026» → abmelden → mit derselben E-Mail
 * anmelden → Willkommensformular erschien erneut. Ersetzt keinen Test gegen einen echten Shopify-Shop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAuthConfig } from "@/lib/auth/config.server";
import { ONBOARDING_COOKIE, SESSION_COOKIE } from "@/lib/auth/cookies";
import { b64urlDecode, seal } from "@/lib/auth/crypto";
import {
  getAuthState,
  handleCallback,
  handleLogin,
  handleLogout,
  handleProfileSave,
  type AuthDeps,
} from "@/lib/auth/handlers.server";
import { clearOidcCaches } from "@/lib/auth/oidc.server";
import {
  PROFILE_KEY,
  PROFILE_NAMESPACE,
  TERMS_VERSION,
  normalizePlayerName,
  type PlayerProfile,
} from "@/lib/auth/profile";
import { parseStoredProfile } from "@/lib/auth/profile.server";
import { ONBOARDING_MAX_MS, onboardingTtlMs } from "@/lib/auth/session.server";
import {
  ACCESS_TOKEN,
  CUSTOMER_ID,
  PROFILE_K,
  PROFILE_NS,
  VALID_ENV,
  mockShopify,
  nextCookieHeader,
  type MockOptions,
} from "./auth-fixtures";

const APP = VALID_ENV.APP_BASE_URL;
const T0 = Date.now();
const MIN = 60 * 1000;
const WHALER: PlayerProfile = { name: "Whaler2026", newsletter: false };
const VALID = { name: "Whaler2026", newsletter: false, terms: true };

let now = T0;
type Shop = Awaited<ReturnType<typeof mockShopify>>;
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
const cookieNamed = (res: Response, name: string) =>
  setCookies(res).find((c) => c.startsWith(`${name}=`));

/** Anmeldung eines Testkunden: Login-Start → «Shopify» → Rückruf. */
async function signInAs(shop: Shop, customer = "42", returnTo = "/start") {
  const d = deps(shop);
  const login = await handleLogin(get(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`), d);
  const started = nextCookieHeader(login);
  const callback = await handleCallback(
    new Request(shop.authorize(loc(login), customer), { headers: { cookie: started } }),
    d,
  );
  return { d, callback, cookie: nextCookieHeader(callback, started) };
}

function saveRequest(
  cookie: string,
  body: unknown = VALID,
  h: { origin?: string | null; type?: string | null; method?: string; site?: string } = {},
) {
  const headers: Record<string, string> = { cookie };
  const origin = h.origin === undefined ? APP : h.origin;
  if (origin) headers["origin"] = origin;
  const type = h.type === undefined ? "application/json" : h.type;
  if (type) headers["content-type"] = type;
  if (h.site) headers["sec-fetch-site"] = h.site;
  const method = h.method ?? "POST";
  return new Request(`${APP}/auth/profile`, {
    method,
    headers,
    ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });
}
const save = (shop: Shop, cookie: string, body: unknown = VALID, h = {}) =>
  handleProfileSave(saveRequest(cookie, body, h), deps(shop));
const statusOf = async (shop: Shop, cookie: string) =>
  (await getAuthState(get("/start", cookie), deps(shop))).status;
async function logout(shop: Shop, cookie: string) {
  const res = await handleLogout(
    new Request(`${APP}/auth/logout`, { method: "POST", headers: { cookie, origin: APP } }),
    deps(shop),
  );
  return nextCookieHeader(res, cookie);
}
const writes = (shop: Shop) => shop.graphqlCalls.filter((c) => c.query.includes("metafieldsSet"));

beforeEach(() => {
  now = T0;
  clearOidcCaches();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("neuer Kunde: Willkommensformular einmal, Profil in Shopify", () => {
  it("Rückruf: kein Profil → Sitzung ohne Profil + Onboarding-Cookie (Strict, HttpOnly, Secure, __Host-, 15 min)", async () => {
    const shop = await mockShopify();
    const { callback, cookie } = await signInAs(shop);
    const ob = cookieNamed(callback, ONBOARDING_COOKIE)!;
    expect(ob).toMatch(
      /^__Host-sw_onboard=v1\.[\w-]+\.[\w-]+; Max-Age=900; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    );
    expect(await statusOf(shop, cookie)).toMatchObject({
      loggedIn: true,
      profile: null,
      firstName: "Anna",
    });
  });

  it("Speichern: Metafeld des eigenen Kontos angelegt, neue Sitzung mit Profil, Onboarding-Cookie sofort gelöscht", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    now = T0 + 2 * MIN;
    const res = await save(shop, cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, profile: WHALER });
    expect(cookieNamed(res, ONBOARDING_COOKIE)).toBe(
      `${ONBOARDING_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`,
    );
    // Sitzung läuft weiter zur ursprünglichen Zeit ab (7 Tage ab Anmeldung)
    expect(cookieNamed(res, SESSION_COOKIE)).toContain(
      `Max-Age=${7 * 24 * 3600 - 120}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    );
    const stored = JSON.parse(shop.profileValue("42")!);
    expect(stored).toEqual({
      v: 1,
      name: "Whaler2026",
      newsletter: false,
      termsVersion: TERMS_VERSION,
      termsAcceptedAt: new Date(T0 + 2 * MIN).toISOString(),
    });
    const [write] = writes(shop);
    expect(write!.token).toBe(ACCESS_TOKEN);
    expect(write!.variables).toEqual({
      metafields: [
        {
          ownerId: CUSTOMER_ID,
          namespace: "custom",
          key: "switcher_advent_profile",
          type: "json",
          value: shop.profileValue("42"),
          compareDigest: null, // nur anlegen, nie ein bestehendes Profil überschreiben
        },
      ],
    });
    const after = nextCookieHeader(res, cookie);
    expect(after).not.toContain(ONBOARDING_COOKIE);
    expect(await statusOf(shop, after)).toMatchObject({ loggedIn: true, profile: WHALER });
  });

  it("Name wird bereinigt (Leerraum), Newsletter-Wunsch gespeichert", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    const res = await save(shop, cookie, {
      name: "  Whaler   2026 ",
      newsletter: true,
      terms: true,
    });
    expect(await res.json()).toEqual({
      ok: true,
      profile: { name: "Whaler 2026", newsletter: true },
    });
  });

  it("Wiederholung mit alter Sitzung und altem Onboarding-Cookie nach dem Speichern überschreibt nichts", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    await save(shop, cookie);
    const before = shop.profileValue("42");
    const replay = await save(shop, cookie, { name: "Anderer", newsletter: true, terms: true });
    expect(await replay.json()).toEqual({ ok: true, profile: WHALER });
    expect(shop.profileValue("42")).toBe(before);
    expect(writes(shop)).toHaveLength(1);
  });

  it("Profil schon in der Sitzung → bestehendes Profil, kein Aufruf bei Shopify", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    const after = nextCookieHeader(await save(shop, cookie), cookie);
    const calls = shop.graphqlCalls.length;
    const res = await save(shop, after, { name: "Anderer", newsletter: true, terms: true });
    expect(await res.json()).toEqual({ ok: true, profile: WHALER });
    expect(shop.graphqlCalls).toHaveLength(calls);
  });

  it("unbrauchbarer Metafeld-Inhalt → wie neuer Spieler; Speichern ersetzt ihn gezielt (compareDigest)", async () => {
    const shop = await mockShopify();
    shop.setProfileValue("42", "{kaputt");
    const { callback, cookie } = await signInAs(shop);
    expect(cookieNamed(callback, ONBOARDING_COOKIE)).toContain("Max-Age=900");
    expect((await statusOf(shop, cookie)).profile).toBeNull();
    const res = await save(shop, cookie);
    expect(await res.json()).toEqual({ ok: true, profile: WHALER });
    const mf = (writes(shop)[0]!.variables as { metafields: { compareDigest: unknown }[] })
      .metafields[0]!;
    expect(mf.compareDigest).toMatch(/^digest-/);
    expect(parseStoredProfile(shop.profileValue("42"))).toEqual(WHALER);
  });
});

describe("Regression: Abmelden und erneut anmelden", () => {
  it("gleicher Kunde, gleiche E-Mail → Profil «Whaler2026» wiedererkannt, kein Onboarding-Cookie", async () => {
    const shop = await mockShopify();
    const first = await signInAs(shop, "42", "/spiel/tauchgang");
    const savedRes = await save(shop, first.cookie);
    const out = await logout(shop, nextCookieHeader(savedRes, first.cookie));
    expect(out).not.toContain(SESSION_COOKIE);
    expect((await statusOf(shop, out)).loggedIn).toBe(false);

    const again = await signInAs(shop, "42", "/spiel/tauchgang");
    expect(loc(again.callback)).toBe("/start?returnTo=%2Fspiel%2Ftauchgang");
    // wiederkehrender Kunde: kein Token wird aufbewahrt, ein altes Onboarding-Cookie wird gelöscht
    expect(cookieNamed(again.callback, ONBOARDING_COOKIE)).toContain("Max-Age=0");
    expect(await statusOf(shop, again.cookie)).toMatchObject({ loggedIn: true, profile: WHALER });
  });

  it("anderer Kunde nach dem Abmelden: eigenes (leeres) Profil; beide Profile bleiben getrennt", async () => {
    const shop = await mockShopify();
    shop.addCustomer("77", "Bea");
    const a = await signInAs(shop, "42");
    await logout(shop, nextCookieHeader(await save(shop, a.cookie), a.cookie));

    const b = await signInAs(shop, "77");
    const stB = await statusOf(shop, b.cookie);
    expect(stB).toMatchObject({ loggedIn: true, profile: null, firstName: "Bea" });
    expect(stB.accountTag).not.toBe((await statusOf(shop, a.cookie)).accountTag);
    expect(JSON.stringify(stB)).not.toContain("Whaler2026");
    const resB = await save(shop, b.cookie, { name: "Bea B.", newsletter: true, terms: true });
    expect(await resB.json()).toEqual({ ok: true, profile: { name: "Bea B.", newsletter: true } });
    await logout(shop, nextCookieHeader(resB, b.cookie));

    expect(parseStoredProfile(shop.profileValue("42"))).toEqual(WHALER);
    expect(parseStoredProfile(shop.profileValue("77"))).toEqual({
      name: "Bea B.",
      newsletter: true,
    });
    expect((await statusOf(shop, (await signInAs(shop, "42")).cookie)).profile).toEqual(WHALER);
    expect((await statusOf(shop, (await signInAs(shop, "77")).cookie)).profile).toEqual({
      name: "Bea B.",
      newsletter: true,
    });
  });

  it("Onboarding-Cookie von Kunde A mit der Sitzung von Kunde B → abgelehnt, nichts geschrieben", async () => {
    const shop = await mockShopify();
    shop.addCustomer("77", "Bea");
    const a = await signInAs(shop, "42");
    const b = await signInAs(shop, "77");
    const obA = a.cookie.split("; ").find((c) => c.startsWith(`${ONBOARDING_COOKIE}=`))!;
    const sessB = b.cookie.split("; ").find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    const res = await save(shop, `${sessB}; ${obA}`);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "onboarding_expired" });
    expect(cookieNamed(res, ONBOARDING_COOKIE)).toContain("Max-Age=0");
    expect(shop.graphqlCalls.filter((c) => c.query.includes("metafieldsSet"))).toHaveLength(0);
    expect(shop.profileValue("42")).toBeNull();
    expect(shop.profileValue("77")).toBeNull();
  });
});

describe("fail closed: Shopify verweigert Lesen oder Schreiben", () => {
  it("Lesen verweigert (ACCESS_DENIED neben Teildaten) → keine Sitzung, Hinweis «profile», nie als neuer Spieler", async () => {
    const shop = await mockShopify({ profileReadDenied: true });
    const { callback, cookie } = await signInAs(shop);
    expect(loc(callback)).toBe("/start?auth_error=profile");
    expect(
      setCookies(callback).some(
        (c) => c.startsWith(`${SESSION_COOKIE}=`) && !c.includes("Max-Age=0"),
      ),
    ).toBe(false);
    expect(cookieNamed(callback, ONBOARDING_COOKIE)).toContain("Max-Age=0");
    expect((await statusOf(shop, cookie)).loggedIn).toBe(false);
  });

  it("GraphQL-Endpunkt nicht ermittelbar → unavailable, keine Sitzung; danach wieder normal (nicht gecacht)", async () => {
    const shop = await mockShopify();
    let down = true;
    const flaky = {
      ...shop,
      fetch: (input: string, init?: RequestInit) =>
        down && input.endsWith("/.well-known/customer-account-api")
          ? Promise.resolve(new Response("{}", { status: 503 }))
          : shop.fetch(input, init),
    } as Shop;
    const first = await signInAs(flaky);
    expect(loc(first.callback)).toBe("/start?auth_error=unavailable");
    down = false;
    const second = await signInAs(flaky);
    expect(loc(second.callback)).toBe("/start");
  });

  it("Schreiben verweigert → 502 denied, Sitzung und Metafeld unverändert, Onboarding bleibt; erneuter Versuch klappt", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    shop.options.profileWriteDenied = true;
    const res = await save(shop, cookie);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "denied" });
    expect(setCookies(res)).toEqual([]);
    expect(shop.profileValue("42")).toBeNull();
    expect((await statusOf(shop, cookie)).profile).toBeNull();
    shop.options.profileWriteDenied = false;
    expect(await (await save(shop, cookie)).json()).toEqual({ ok: true, profile: WHALER });
  });

  it.each<[string, MockOptions, number, string]>([
    ["userErrors", { profileWriteUserError: true }, 502, "failed"],
    ["Shopify nicht erreichbar", { graphqlDown: true }, 503, "unavailable"],
  ])(
    "Schreiben scheitert (%s) → Fehlercode, nichts gespeichert",
    async (_n, fault, status, error) => {
      const shop = await mockShopify();
      const { cookie } = await signInAs(shop);
      Object.assign(shop.options, fault);
      const res = await save(shop, cookie);
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ok: false, error });
      expect(setCookies(res)).toEqual([]);
      expect(shop.profileValue("42")).toBeNull();
    },
  );

  it("Lesen vor dem Schreiben verweigert → denied, nichts geschrieben", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    shop.options.profileReadDenied = true;
    const res = await save(shop, cookie);
    expect(await res.json()).toEqual({ ok: false, error: "denied" });
    expect(writes(shop)).toHaveLength(0);
  });
});

describe("Onboarding-Cookie: kurzlebig, gebunden, verschlüsselt", () => {
  it("nach 15 Minuten abgelaufen → 401 onboarding_expired, Cookie gelöscht, kein Schreibversuch", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    now = T0 + 15 * MIN - 1000;
    shop.options.profileWriteDenied = true; // nur um zu zeigen: bis hier wird noch gespeichert/versucht
    expect((await save(shop, cookie)).status).toBe(502);
    shop.options.profileWriteDenied = false;
    now = T0 + 15 * MIN + 1;
    const calls = shop.graphqlCalls.length;
    const res = await save(shop, cookie);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "onboarding_expired" });
    expect(cookieNamed(res, ONBOARDING_COOKIE)).toContain("Max-Age=0");
    expect(shop.graphqlCalls).toHaveLength(calls);
  });

  it.each<[number | null, string | null]>([
    [3600, "Max-Age=900"],
    [600, "Max-Age=540"],
    [null, "Max-Age=900"],
    [90, null],
  ])(
    "Lebensdauer nie länger als das Access-Token (expires_in %o) → %s",
    async (expiresIn, expected) => {
      const shop = await mockShopify({ tokenExpiresIn: expiresIn });
      const { callback, cookie } = await signInAs(shop);
      const ob = cookieNamed(callback, ONBOARDING_COOKIE)!;
      if (expected) expect(ob).toContain(expected);
      else {
        expect(ob).toContain("Max-Age=0");
        expect(await (await save(shop, cookie)).json()).toEqual({
          ok: false,
          error: "onboarding_expired",
        });
      }
    },
  );

  it("onboardingTtlMs: höchstens 15 min, 60 s Reserve zum Token-Ablauf, unter 60 s gar nicht", () => {
    expect(onboardingTtlMs(null)).toBe(ONBOARDING_MAX_MS);
    expect(onboardingTtlMs(86400)).toBe(15 * MIN);
    expect(onboardingTtlMs(300)).toBe(4 * MIN);
    expect(onboardingTtlMs(120)).toBe(MIN);
    expect(onboardingTtlMs(119)).toBe(0);
  });

  it("verändert, fremder Zweck (Sitzungsinhalt) oder anderes Geheimnis → abgelehnt", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    const tampered = cookie.replace(
      /(__Host-sw_onboard=v1\.[\w-]+\.)([\w-]{4})/,
      (_m, a, b) => a + (b === "AAAA" ? "BBBB" : "AAAA"),
    );
    expect(await (await save(shop, tampered)).json()).toEqual({
      ok: false,
      error: "onboarding_expired",
    });
    const sessionValue = /__Host-sw_session=([^;]+)/.exec(cookie)![1];
    const swapped = cookie.replace(
      /__Host-sw_onboard=[^;]+/,
      `${ONBOARDING_COOKIE}=${sessionValue}`,
    );
    expect(await (await save(shop, swapped)).json()).toEqual({
      ok: false,
      error: "onboarding_expired",
    });
    const forged = await seal(
      { v: 1, sub: CUSTOMER_ID, at: ACCESS_TOKEN, exp: now + MIN },
      "another-session-secret-0123456789-xyz",
      "sw-onboarding-v1",
    );
    const foreign = cookie.replace(/__Host-sw_onboard=[^;]+/, `${ONBOARDING_COOKIE}=${forged}`);
    expect(await (await save(shop, foreign)).json()).toEqual({
      ok: false,
      error: "onboarding_expired",
    });
    expect(writes(shop)).toHaveLength(0);
  });

  it("Inhalt nicht lesbar: weder Token noch Kunden-ID im Klartext oder base64-dekodiert", async () => {
    const shop = await mockShopify();
    const { callback } = await signInAs(shop);
    const value = /^__Host-sw_onboard=([^;]+)/.exec(cookieNamed(callback, ONBOARDING_COOKIE)!)![1]!;
    const decoded = value
      .split(".")
      .slice(1)
      .map((part) => new TextDecoder().decode(b64urlDecode(part)))
      .join("");
    for (const secret of [ACCESS_TOKEN, CUSTOMER_ID, "Customer", "shcat"]) {
      expect(value).not.toContain(secret);
      expect(decoded).not.toContain(secret);
    }
  });

  it("Abmelden löscht das Onboarding-Cookie", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    expect(cookie).toContain(ONBOARDING_COOKIE);
    expect(await logout(shop, cookie)).not.toContain(ONBOARDING_COOKIE);
  });
});

describe("POST /auth/profile: Anfrage-Prüfungen", () => {
  it("nur POST; fremde Seite → 403 ohne Shopify-Aufruf; ohne Origin nur mit Sec-Fetch-Site same-origin", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    const calls = shop.graphqlCalls.length;
    expect((await save(shop, cookie, VALID, { method: "GET" })).status).toBe(405);
    const evil = await save(shop, cookie, VALID, { origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    expect(await evil.json()).toEqual({ ok: false, error: "forbidden" });
    expect((await save(shop, cookie, VALID, { origin: null, site: "cross-site" })).status).toBe(
      403,
    );
    expect((await save(shop, cookie, VALID, { origin: null })).status).toBe(403);
    expect(shop.graphqlCalls).toHaveLength(calls);
    expect((await save(shop, cookie, VALID, { origin: null, site: "same-origin" })).status).toBe(
      200,
    );
  });

  it("kein JSON-Inhaltstyp (z. B. einfaches Formular) → 415", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    for (const type of [
      "text/plain",
      "application/x-www-form-urlencoded",
      "multipart/form-data",
      null,
    ])
      expect((await save(shop, cookie, VALID, { type })).status).toBe(415);
    expect(writes(shop)).toHaveLength(0);
  });

  it("ohne, mit abgelaufener oder alter (v1) Sitzung → 401 session", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    const onlyOnboarding = cookie
      .split("; ")
      .filter((c) => c.startsWith(ONBOARDING_COOKIE))
      .join("; ");
    expect(await (await save(shop, onlyOnboarding)).json()).toEqual({
      ok: false,
      error: "session",
    });
    const v1 = await seal(
      { v: 1, sub: CUSTOMER_ID, name: "Anna", iat: now, exp: now + 3600_000 },
      VALID_ENV.SESSION_SECRET,
      "sw-session-v1",
    );
    const old = cookie.replace(/__Host-sw_session=[^;]+/, `${SESSION_COOKIE}=${v1}`);
    expect(await (await save(shop, old)).json()).toEqual({ ok: false, error: "session" });
    expect((await statusOf(shop, old)).loggedIn).toBe(false); // alte Sitzungen: einmal neu anmelden
    now = T0 + 8 * 24 * 3600 * 1000;
    expect(await (await save(shop, cookie)).json()).toEqual({ ok: false, error: "session" });
    expect(writes(shop)).toHaveLength(0);
  });

  it.each<[string, unknown]>([
    ["Teilnahmebedingungen nicht bestätigt", { ...VALID, terms: false }],
    ["Teilnahmebedingungen fehlen", { name: "Whaler2026", newsletter: false }],
    ["Bedingungen als Text", { ...VALID, terms: "true" }],
    ["Name zu kurz", { ...VALID, name: "W" }],
    ["Name zu lang", { ...VALID, name: "W".repeat(21) }],
    ["Name leer", { ...VALID, name: "   " }],
    ["Name kein Text", { ...VALID, name: 42 }],
    ["Steuerzeichen", { ...VALID, name: "Wal\u0007er" }],
    ["unsichtbares Zeichen", { ...VALID, name: "Wal​er" }],
    ["Schreibrichtungs-Umschalter", { ...VALID, name: "Wal‮er" }],
    ["Newsletter kein Wahrheitswert", { ...VALID, newsletter: "ja" }],
    ["Liste statt Objekt", [VALID]],
    ["kein JSON", "{name:"],
  ])("ungültige Eingabe (%s) → 400 invalid, nichts geschrieben", async (_n, body) => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    const res = await save(shop, cookie, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid" });
    expect(writes(shop)).toHaveLength(0);
  });

  it("übergrosser Inhalt → 413", async () => {
    const shop = await mockShopify();
    const { cookie } = await signInAs(shop);
    expect((await save(shop, cookie, { ...VALID, pad: "x".repeat(5000) })).status).toBe(413);
  });

  it("nicht eingerichtet → 503 not_configured", async () => {
    const shop = await mockShopify();
    const res = await handleProfileSave(saveRequest(""), deps(shop, {}));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "not_configured" });
  });
});

describe("keine Kunden-ID und kein Token im Browser", () => {
  it("ganzer Ablauf A → B → A: keine Antwort, kein Cookie und kein Status enthält Kunden-ID oder Token", async () => {
    const shop = await mockShopify();
    shop.addCustomer("77", "Bea");
    const seen: string[] = [];
    const record = async (res: Response) => {
      seen.push(loc(res), ...setCookies(res), await res.clone().text());
      return res;
    };
    const a = await signInAs(shop, "42");
    await record(a.callback);
    const savedA = await record(await save(shop, a.cookie));
    seen.push(JSON.stringify(await statusOf(shop, nextCookieHeader(savedA, a.cookie))));
    const b = await signInAs(shop, "77");
    await record(b.callback);
    await record(await save(shop, b.cookie, { name: "Bea B.", newsletter: true, terms: true }));
    seen.push(JSON.stringify(await statusOf(shop, b.cookie)));
    const again = await signInAs(shop, "42");
    await record(again.callback);
    const st = await statusOf(shop, again.cookie);
    seen.push(JSON.stringify(st));
    expect(Object.keys(st).sort()).toEqual(
      ["accountTag", "bypass", "configured", "firstName", "loggedIn", "profile", "reason"].sort(),
    );
    const all = seen.join("\n");
    for (const secret of [
      ACCESS_TOKEN,
      shop.customers.get("77")!.token,
      "shcrt_test",
      "gid://shopify/Customer",
      CUSTOMER_ID,
      VALID_ENV.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET,
      VALID_ENV.SESSION_SECRET,
      "digest-",
    ])
      expect(all).not.toContain(secret);
  });
});

describe("Regeln für Spielername und gespeicherten Inhalt", () => {
  it("normalizePlayerName", () => {
    expect(normalizePlayerName(" Whaler2026 ")).toBe("Whaler2026");
    expect(normalizePlayerName("Zoë Müller")).toBe("Zoë Müller");
    expect(normalizePlayerName("Zé")).toBe("Zé"); // NFC
    expect(normalizePlayerName("🐋🐋")).toBe("🐋🐋");
    expect(normalizePlayerName("🐋".repeat(20))).toBe("🐋".repeat(20)); // 20 Zeichen, nicht UTF-16-Einheiten
    expect(normalizePlayerName("W")).toBeNull();
    expect(normalizePlayerName("Tab\tName")).toBe("Tab Name");
    expect(normalizePlayerName("Ze\u0000ro")).toBeNull();
    expect(normalizePlayerName(null)).toBeNull();
  });

  it("parseStoredProfile akzeptiert nur das eigene Format", () => {
    const ok = JSON.stringify({
      v: 1,
      name: "Wal",
      newsletter: true,
      termsVersion: "x",
      termsAcceptedAt: "y",
    });
    expect(parseStoredProfile(ok)).toEqual({ name: "Wal", newsletter: true });
    for (const bad of [
      "{",
      "null",
      "[]",
      JSON.stringify({
        v: 2,
        name: "Wal",
        newsletter: true,
        termsVersion: "x",
        termsAcceptedAt: "y",
      }),
      JSON.stringify({
        v: 1,
        name: "W",
        newsletter: true,
        termsVersion: "x",
        termsAcceptedAt: "y",
      }),
      JSON.stringify({
        v: 1,
        name: "Wal",
        newsletter: "ja",
        termsVersion: "x",
        termsAcceptedAt: "y",
      }),
      JSON.stringify({ v: 1, name: "Wal", newsletter: true }),
    ])
      expect(parseStoredProfile(bad)).toBeNull();
    expect(parseStoredProfile(42)).toBeNull();
  });
});

describe("Metafeld-Definition aus dem Shopify-Admin: custom.switcher_advent_profile", () => {
  const ADMIN_VALUE = JSON.stringify({
    v: 1,
    name: "Whaler2026",
    newsletter: false,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: "2026-11-19T20:00:00.000Z",
  });

  it("Code verwendet genau Namespace «custom» und Schlüssel «switcher_advent_profile» (wie der Test-Shop)", () => {
    expect(PROFILE_NAMESPACE).toBe("custom");
    expect(PROFILE_KEY).toBe("switcher_advent_profile");
    expect([PROFILE_NS, PROFILE_K]).toEqual([PROFILE_NAMESPACE, PROFILE_KEY]);
  });

  it("Lesen bei der Anmeldung fragt genau dieses Metafeld ab", async () => {
    const shop = await mockShopify();
    await signInAs(shop);
    const [read] = shop.graphqlCalls;
    expect(read!.token).toBe(ACCESS_TOKEN);
    expect(read!.query).toContain('metafield(namespace: "custom", key: "switcher_advent_profile")');
    expect(read!.query).not.toContain("switcher_advent.profile");
    expect(read!.query).not.toContain('key: "profile"');
  });

  it("Profil im Metafeld custom.switcher_advent_profile → bei der Anmeldung erkannt, kein Onboarding", async () => {
    const shop = await mockShopify();
    shop.setProfileValue("42", ADMIN_VALUE);
    const { callback, cookie } = await signInAs(shop, "42", "/spiel/tauchgang");
    expect(cookieNamed(callback, ONBOARDING_COOKIE)).toContain("Max-Age=0");
    expect(await statusOf(shop, cookie)).toMatchObject({ loggedIn: true, profile: WHALER });
  });

  it("Speichern schreibt genau custom.switcher_advent_profile (JSON) und liest es danach wieder", async () => {
    const shop = await mockShopify();
    const first = await signInAs(shop);
    const res = await save(shop, first.cookie);
    expect(res.status).toBe(200);
    const [write] = writes(shop);
    const mf = (write!.variables as { metafields: Record<string, unknown>[] }).metafields[0]!;
    expect(mf).toMatchObject({ namespace: "custom", key: "switcher_advent_profile", type: "json" });
    expect(parseStoredProfile(shop.profileValue("42"))).toEqual(WHALER);
    await logout(shop, nextCookieHeader(res, first.cookie));
    expect((await statusOf(shop, (await signInAs(shop)).cookie)).profile).toEqual(WHALER);
  });

  it("Test-Shop ist streng wie Shopify: anderes Metafeld lesen → null, schreiben → ACCESS_DENIED", async () => {
    const shop = await mockShopify();
    shop.setProfileValue("42", ADMIN_VALUE);
    const gql = async (query: string, variables?: unknown) =>
      (await (
        await shop.fetch("https://shopify.test/customer/api/2026-01/graphql", {
          method: "POST",
          headers: { Authorization: ACCESS_TOKEN, "Content-Type": "application/json" },
          body: JSON.stringify({ query, variables }),
        })
      ).json()) as {
        data?: Record<string, unknown>;
        errors?: { extensions?: { code?: string } }[];
      };
    const read = (ns: string, key: string) =>
      gql(
        `query { customer { id metafield(namespace: "${ns}", key: "${key}") { value compareDigest } } }`,
      );
    expect(
      (
        (await read("custom", "switcher_advent_profile")).data!["customer"] as {
          metafield: unknown;
        }
      ).metafield,
    ).not.toBeNull();
    for (const [ns, key] of [
      ["switcher_advent", "profile"],
      ["custom", "profile"],
      ["switcher_advent", "switcher_advent_profile"],
    ])
      expect(
        ((await read(ns!, key!)).data!["customer"] as { metafield: unknown }).metafield,
      ).toBeNull();
    const write = await gql(
      "mutation M($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { userErrors { code } } }",
      {
        metafields: [
          {
            ownerId: CUSTOMER_ID,
            namespace: "switcher_advent",
            key: "profile",
            type: "json",
            value: "{}",
            compareDigest: null,
          },
        ],
      },
    );
    expect(write.errors?.[0]?.extensions?.code).toBe("ACCESS_DENIED");
  });
});
