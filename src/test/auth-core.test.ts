/**
 * Shopify-Anmeldung, Bausteine: PKCE (RFC-7636-Testvektor), Verschlüsselung der Cookies, Cookie-Attribute,
 * Rücksprungziele und Konfiguration (fehlend / Platzhalter / unsicher → nicht eingerichtet, ohne Werte zu verraten).
 */
import { describe, expect, it } from "vitest";
import { loadAuthConfig } from "@/lib/auth/config.server";
import { SESSION_COOKIE, parseCookies, serializeCookie } from "@/lib/auth/cookies";
import {
  b64urlDecode,
  b64urlEncode,
  pkceChallenge,
  randomToken,
  seal,
  timingSafeEqual,
  unseal,
} from "@/lib/auth/crypto";
import { safeReturnTo } from "@/lib/auth/return-to";
import { VALID_ENV } from "./auth-fixtures";

const SECRET = VALID_ENV.SESSION_SECRET;

describe("PKCE und Zufallswerte", () => {
  it("S256 entspricht dem Testvektor aus RFC 7636 (Anhang B)", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
  it("Zufallswerte: 43 Zeichen base64url, nie gleich", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });
  it("base64url hin und zurück; zeitkonstanter Vergleich", () => {
    const bytes = new Uint8Array([0, 255, 62, 63, 1, 2, 3]);
    expect([...b64urlDecode(b64urlEncode(bytes))]).toEqual([...bytes]);
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
  });
});

describe("verschlüsselte Cookies", () => {
  it("hin und zurück; Inhalt ist nicht lesbar", async () => {
    const sealed = await seal({ sub: "gid://shopify/Customer/1", name: "Anna" }, SECRET, "p1");
    expect(sealed).not.toContain("Anna");
    expect(await unseal(sealed, SECRET, "p1")).toEqual({
      sub: "gid://shopify/Customer/1",
      name: "Anna",
    });
  });
  it("verändert, falsches Geheimnis oder falscher Zweck → null", async () => {
    const sealed = await seal({ a: 1 }, SECRET, "p1");
    const [v, iv, ct] = sealed.split(".");
    const flipped = `${v}.${iv}.${ct!.slice(0, -2)}${ct!.slice(-2) === "AA" ? "AB" : "AA"}`;
    expect(await unseal(flipped, SECRET, "p1")).toBeNull();
    expect(await unseal(sealed, `${SECRET}x`, "p1")).toBeNull();
    expect(await unseal(sealed, SECRET, "p2")).toBeNull();
    expect(await unseal("garbage", SECRET, "p1")).toBeNull();
  });
  it("Cookie-Attribute: HttpOnly, Secure, SameSite=Lax, Pfad /, __Host-Präfix", () => {
    const c = serializeCookie(SESSION_COOKIE, "v", 60);
    expect(c).toBe("__Host-sw_session=v; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax");
    expect(parseCookies("a=1; __Host-sw_session=xyz; b=2")[SESSION_COOKIE]).toBe("xyz");
  });
});

describe("Rücksprungziel", () => {
  it("nur eigene Seiten, sonst /start", () => {
    for (const ok of [
      "/start",
      "/spiel/tauchgang",
      "/spiel/farbenlager",
      "/spiel/geschenkturm",
      "/spiel/bescherung",
      "/ergebnis/bescherung",
    ])
      expect(safeReturnTo(ok)).toBe(ok);
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/spiel/x",
      "/spiel/tauchgang?x=1",
      "javascript:alert(1)",
      "",
      null,
      42,
    ])
      expect(safeReturnTo(bad)).toBe("/start");
  });
});

describe("Konfiguration", () => {
  it("vollständig → ok, mit abgeleiteten Rücksprung-Adressen und 7 Tagen Sitzung", () => {
    const r = loadAuthConfig(VALID_ENV);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.config.redirectUri).toBe("https://advent.test/auth/callback");
      expect(r.config.postLogoutRedirectUri).toBe("https://advent.test/start");
      expect(r.config.sessionMaxAge).toBe(604800);
    }
  });
  it("leer, Platzhalter, http, kurzes Geheimnis → nicht eingerichtet; Meldungen enthalten keine Werte", () => {
    expect(loadAuthConfig({}).ok).toBe(false);
    const r = loadAuthConfig({
      ...VALID_ENV,
      SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID: "<client-id>",
      APP_BASE_URL: "http://advent.test",
      SESSION_SECRET: "short",
      SHOPIFY_STORE_DOMAIN: "https://test-store.myshopify.com",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problems.join(" ")).toMatch(/SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID.*Platzhalter/);
      expect(r.problems.join(" ")).toMatch(/APP_BASE_URL/);
      expect(r.problems.join(" ")).toMatch(/SESSION_SECRET/);
      expect(r.problems.join(" ")).toMatch(/SHOPIFY_STORE_DOMAIN/);
      expect(r.problems.join(" ")).not.toContain("short");
    }
  });
  it("http nur für localhost/127.0.0.1 und nur auf dem Dev-Server", () => {
    const local = { ...VALID_ENV, APP_BASE_URL: "http://127.0.0.1:5201" };
    expect(loadAuthConfig(local, true).ok).toBe(true);
    expect(loadAuthConfig(local, false).ok).toBe(false); // Produktions-Build
    expect(loadAuthConfig({ ...VALID_ENV, APP_BASE_URL: "http://advent.test" }, true).ok).toBe(
      false,
    );
  });
  it("die Platzhalter aus .env.example gelten nie als eingerichtet", async () => {
    const { readFileSync } = await import("node:fs");
    const env = Object.fromEntries(
      readFileSync(".env.example", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    );
    expect(Object.keys(env)).toEqual(expect.arrayContaining(Object.keys(VALID_ENV)));
    expect(Object.keys(env).some((k) => k.startsWith("VITE_"))).toBe(false);
    expect(loadAuthConfig(env).ok).toBe(false);
  });
});
