# Shopify customer login — implementation notes

Status 21.11.2026: **implemented, tested automatically against a mock Shopify server (§8) and partly tested by hand
against the real Shopify development store (§7a).** Passed against the development store: a new customer signs in
through Shopify's hosted login and Shopify creates the customer account; the welcome form appears and saves the
player profile; a returning customer is recognised without the form; a second new customer gets their own form and
profile; switching back to the first customer shows only the first customer's name; both profiles were confirmed
independently in Shopify Admin. **Still open** (not yet tested against Shopify): logout behaviour, session expiry,
cancelled or invalid login, cookie security, forwarding to the originally requested game, another browser, profile
access denied, the 15-minute onboarding window and the protected game routes (§7). D1 (error screen with Chrome page
translation) is fixed and passed the real-browser re-test with Chrome translation on 20.11.2026. The production store is not set up
and has not been tested.

The same code runs on the live Cloudflare client-review preview; status there: §7b.

History: a first development-store test on 19.11.2026 found that a returning customer saw the welcome form again
after logout (the profile lived only in the browser). The fix (profile in a Shopify customer metafield, §4c) is the
version tested on 20.11.2026.

## 1. Architecture (as approved)

- **Shopify Customer Account API** (OpenID Connect / OAuth 2.0 authorization-code flow), via the **Headless** sales
  channel, client type **Confidential**.
- All OAuth work happens on the server (TanStack Start server routes on the Cloudflare Worker). The browser never sees
  the client secret, the authorization code exchange, the access token or the id_token.
- PKCE (S256) **and** client secret (HTTP Basic) on the token request; `state` and `nonce` validated.
- After login the app keeps an **encrypted, HttpOnly session cookie** (customer id, first name, player profile).
  Refresh tokens are discarded unread. The access token is discarded immediately for customers who already have a
  player profile; only for a **new** customer it is kept in the short-lived encrypted onboarding cookie (§4c) until the
  welcome form is saved. The id_token is kept inside the session cookie only as `id_token_hint` for Shopify logout.
- Endpoints are not hard-coded: they are read from `https://{store}/.well-known/openid-configuration` (cached 1 h).

| Piece | File |
|---|---|
| Login start `GET /auth/login?returnTo=…` | `src/routes/auth.login.tsx` → `handleLogin` |
| Callback `GET /auth/callback` | `src/routes/auth.callback.tsx` → `handleCallback` |
| Logout `POST /auth/logout` | `src/routes/auth.logout.tsx` → `handleLogout` |
| Save welcome form `POST /auth/profile` | `src/routes/auth.profile.tsx` → `handleProfileSave` |
| Request logic (login, callback, logout, status, profile save) | `src/lib/auth/handlers.server.ts` |
| Discovery, code exchange, id_token verification, logout URL | `src/lib/auth/oidc.server.ts` |
| Player profile: read/write metafield (server) | `src/lib/auth/profile.server.ts` |
| Player profile: name rules, types (shared); save call (browser) | `src/lib/auth/profile.ts`, `profile-client.ts` |
| Config from environment (fail closed) | `src/lib/auth/config.server.ts` |
| Session / OAuth-state / onboarding cookies | `src/lib/auth/session.server.ts`, `cookies.ts` |
| AES-GCM sealing, PKCE, random values | `src/lib/auth/crypto.ts` |
| Return-path allow-list | `src/lib/auth/return-to.ts` |
| Auth status server function (for pages) | `src/lib/auth/auth-fns.ts`, `types.ts` |
| Game protection (layout route) | `src/routes/spiel.tsx` + `src/lib/auth/game-guard.ts` |
| Result-page protection (layout route) | `src/routes/ergebnis.tsx` (same guard) |
| Account tag (server) | `accountTag()` in `src/lib/auth/session.server.ts`, `hmacTag()` in `crypto.ts` |
| Local data isolation + logout cleanup (browser) | `src/lib/account/local-cache.ts` |
| Start-page login UI | `src/routes/start.tsx` (welcome button, notices, logout) |

`*.server.ts` files cannot be imported into the browser bundle (TanStack import protection). The production build was
scanned: no secret variable names, cookie key purposes, `code_verifier`, `token_endpoint` or `id_token_hint` code in
client JavaScript.

### Why this approach (approved 17.11.2026)

- Customers sign in with their **existing Switcher customer account**; Shopify's hosted login handles passwords /
  one-time codes and account creation, so the game never handles credentials (§3).
- The **legacy** customer-account route (Storefront API `customerAccessTokenCreate` with email + password) was ruled
  out: it would make the game handle passwords, and Shopify has deprecated legacy customer accounts (§6.1).
- **Confidential client + server-side code exchange:** the client secret and all tokens stay on the server; the
  browser only holds an encrypted, HttpOnly session cookie.
- The game-specific **player profile** is stored on the Shopify customer itself (metafield, §4c), so it follows the
  customer across devices without a separate database.

### Testing and placeholder approach (overview)

| Stage | How | Where documented |
|---|---|---|
| Placeholders | `.env.example` lists the variable names with placeholder values only; real values go into Lovable Secrets or the test shell, never into files | §5, `docs/operations.md` §2–3 |
| Fail closed | missing, malformed or placeholder values → login «nicht eingerichtet», all games locked | §4 |
| Local test mode | `VITE_LOCAL_GAME_BYPASS=true` simulates a login on the local dev server only | §4, `docs/operations.md` §1 |
| Automated tests | mock Shopify authorization server and mock Customer Account API (real signed id_tokens, PKCE, metafields) | §8 |
| Development store | real Shopify development store through a password-protected HTTPS tunnel | §7, §7a |
| Cloudflare preview | same code on Cloudflare Workers behind the preview password gate (`docs/deployment.md`) | §7b |
| Production store | set up by the client; short repeat test before launch | §6, §9 — PENDING CLIENT DECISION |

## 2. Login flow

```mermaid
sequenceDiagram
    autonumber
    actor P as Player (browser)
    participant G as Game server (/auth/*)
    participant S as Shopify (hosted login + Customer Account API)
    P->>G: GET /auth/login?returnTo=/spiel/…
    G->>G: state, nonce, PKCE verifier → encrypted cookie __Host-sw_oauth
    G-->>P: 302 to Shopify authorization endpoint
    P->>S: sign in (email + one-time code)<br/>unknown email → Shopify creates the customer
    S-->>P: 302 to /auth/callback?code&state
    P->>G: GET /auth/callback
    G->>S: exchange code (client secret + PKCE verifier)
    S-->>G: id_token + access token
    G->>G: verify id_token (signature, issuer, audience, nonce, expiry)
    G->>S: GraphQL: first name + metafield custom.switcher_advent_profile
    S-->>G: profile or empty
    G-->>P: session cookie __Host-sw_session (+ onboarding cookie if new) → 302 /start?returnTo=…
    alt profile exists (returning customer)
        P->>P: /start forwards to the requested game
    else no profile (new customer)
        P->>G: welcome form → POST /auth/profile (name, terms)
        G->>S: metafieldsSet custom.switcher_advent_profile
        S-->>G: saved
        G-->>P: updated session cookie, onboarding cookie deleted → game
    end
```

Step by step:

1. Player taps **«Mit Switcher-Konto anmelden»** on `/start` → browser navigates to `/auth/login?returnTo=/spiel/…`.
2. Server generates `state`, `nonce` and a PKCE verifier (32 random bytes each), stores them plus `returnTo` in the
   encrypted cookie `__Host-sw_oauth` (10 min), and redirects (302) to Shopify's `authorization_endpoint` with
   `scope=openid email customer-account-api:full`, `response_type=code`, `code_challenge_method=S256`.
3. Customer signs in on Shopify's hosted page (email + one-time code).
4. Shopify redirects to `/auth/callback?code&state`. The server
   - clears the OAuth cookie (one-shot), compares `state` in constant time,
   - exchanges the code at `token_endpoint` with Basic auth (client id + secret) and the PKCE verifier,
   - verifies the id_token: signature against JWKS (RS256/ES256 only; `none`/HS* rejected; key-rotation refetch),
     `iss` = discovery issuer, `aud`/`azp` = client id, `exp`, `iat`, `nonce`, `sub`,
   - reads the customer's first name **and player profile** (metafield `custom.switcher_advent_profile`, §4c) from the
     Customer Account GraphQL API in one query. This is required: if the API cannot be reached or denies access,
     there is no session (`auth_error=unavailable` or `profile`),
   - sets `__Host-sw_session` (default 7 days; contains the profile) — for a new customer also the onboarding
     cookie (§4c) — and redirects to **`/start?returnTo=<page>`** (just `/start` when no page was requested), so
     a new customer sees the welcome form before the game (`afterLogin()` in `handlers.server.ts`).
5. The start page (`src/routes/start.tsx`), after the account check of §4a, decides from the **profile in the auth
   status** (from Shopify, never from `localStorage`):
   - **no player profile in the Shopify account** (new customer): the existing «Willkommen!» form with the player
     name pre-filled from the Shopify first name (empty if Shopify returns none). «Los geht's» stays disabled until a
     name of at least 2 characters is entered and the terms («Ich akzeptiere die Teilnahmebedingungen.») are
     accepted. Submitting sends `POST /auth/profile`; only when Shopify has confirmed the save is the page
     **replaced** by the requested game (the back button does not return to the forwarding start page). If saving
     fails, a notice appears under the form and nothing is stored anywhere; if the onboarding window or session
     has expired, the customer is sent through login again;
   - **profile exists** (returning customer — also after logout, on another device or browser): forwarded to the
     requested game at once, without form or hub;
   - **no or an invalid `returnTo`**: no forwarding; the form (if needed) and then the hub on `/start`.
   `returnTo` is checked against the fixed allow-list (§4) on the server *and* again on the start page, so
   `https://…`, `//host`, `javascript:`, unknown games or extra query strings always fall back to `/start`.
   Not signed in: no form and no forwarding; the login button keeps the requested game as `returnTo`.
   (Fixed 18.11.2026: before, the callback redirected straight to the game and the form — including the
   terms acceptance — was skipped for first-time customers who started from a game link.)

Errors never expose details: the browser only gets `/start?auth_error=<code>` with one of
`not_configured · unavailable · cancelled · invalid · failed · profile`, shown as a German notice. Server logs contain only
location + code (`[auth] callback: invalid`), never tokens, codes, emails or config values.

## 3. Registration flow: Shopify account, then the game's welcome form

Creating an account and creating a player are two separate steps with separate owners:

1. **Sign-in and customer account creation — Shopify.** Authentication happens entirely on **Shopify's hosted
   Customer Account login page**. With Shopify's (new) customer accounts, sign-in is passwordless: the customer enters
   an email and the one-time code Shopify sends. If no customer with that email exists, **Shopify creates the customer
   account in that same step**. The game has **no registration page of its own, no password handling and no
   account-creation code — none was implemented and none is required.** Our callback treats new and existing customers
   identically (the id_token `sub` identifies the customer). The start page says «Noch kein Konto? Es wird bei der
   Anmeldung erstellt.»
2. **Game-specific player profile — the game.** After the first sign-in, the game's «Willkommen!» form collects only
   game-specific data: the **player name** shown in the game, the **acceptance of the participation terms**
   (participation consent, stored with the terms version and time) and the optional newsletter preference (stored
   as a preference only, §4c). It is saved in the customer's Shopify metafield (§4c) and shown once per customer.

**Tested against the development store on 20.11.2026 (§7a):** new customers signed in through Shopify's hosted page,
Shopify created their customer accounts, and the game then showed its welcome form and saved the profile. To confirm
account creation independently of the game, check the Shopify Admin customer records (§7a, note).

## 4. Security decisions

- **Cookies:** `__Host-` prefix, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`. Lax is required because
  Shopify returns via a top-level GET navigation (the onboarding cookie of §4c is `SameSite=Strict`). Values are AES-256-GCM sealed; keys derived via HKDF-SHA256 from
  `SESSION_SECRET` with a separate purpose per cookie (a session cookie can never be replayed as an OAuth cookie).
  Tampered, foreign-key or expired cookies are rejected and actively deleted.
- **Open redirect:** `returnTo` is checked against a fixed list (`/start`, `/spiel/<4 games>`, `/ergebnis/<4 games>`).
- **Login CSRF / code injection:** `state` bound to the browser's encrypted cookie; PKCE binds the code to the verifier;
  `nonce` binds the id_token to the login attempt; a code can be used once.
- **Logout:** in the browser, «Abmelden» first deletes all account-specific game data on this device (player name,
  best scores, last scores, vouchers incl. their «revealed» state, the owner entry); only the mute setting stays.
  The player profile is not lost: it lives in the Shopify account (§4c) and comes back with the next login.
  Then a POST to `/auth/logout` (POST only, GET → 405; Origin must equal `APP_BASE_URL`, cross-site → 403) clears
  the session cookie and redirects to Shopify's `end_session_endpoint` with `id_token_hint`, so the Shopify session
  ends too. Cancelling the first-visit name form logs out the same way. Without a logout click see §4a.
- **Fail closed:** if any variable is missing, malformed or still a placeholder from `.env.example`, login is
  «nicht eingerichtet», the button is disabled and all four games stay locked.
- **Tokens:** no `offline_access` scope is requested, and a refresh token, if Shopify returns one anyway, is
  discarded unread. The access token is used in the callback (first name + profile) and then discarded — except for
  a new customer, where it is kept at most 15 minutes in the onboarding cookie (§4c) and deleted after saving.
- **Server-side game gate:** `src/routes/spiel.tsx` is the parent layout route of all four game routes. Its
  `beforeLoad` calls a server function, so a direct request to `/spiel/<game>` without a valid session is answered
  by the **server** with `307 → /start?auth=required&returnTo=…`. `src/routes/ergebnis.tsx` does the same for the
  four result pages (they show local scores and vouchers). The frozen game and result route files are unchanged.
- **Local test mode:** only on the dev server (`import.meta.env.DEV`, compiled to `false` in production), only with
  `VITE_LOCAL_GAME_BYPASS=true`, only on a local host — same rules as the existing password-gate bypass. Through a
  tunnel or hosted preview it is never active.

## 4a. Local game data per customer account (Phase 0)

Best scores, last scores and vouchers are still stored only in the browser (`localStorage`, keys
`switcher-advent:*`, written by the frozen `src/game/storage.ts`). Without a database they cannot follow a customer
to another device. (The **player profile** now lives in the Shopify account, §4c; in the local test mode it still
uses the local `player` key.) Phase 0 ensures that on a **shared device** no customer sees another customer's data:

- **Account tag:** for a valid session the server returns `accountTag` = HMAC-SHA256 (key derived from
  `SESSION_SECRET`, purpose `sw-account-tag-v1`; data = store domain + customer id), first 128 bits, base64url
  (22 characters). Same customer → same tag on every device; it reveals neither the customer id nor anything else.
  Not signed in → `null`. Local test mode → the fixed tag `local-test-mode-account`.
- **Owner check:** the browser stores the owning tag under `switcher-advent-account`. Before anything reads the game
  data, `ensureLocalOwner(accountTag)` compares it with the signed-in account:

  | Situation | Result |
  |---|---|
  | same account (e.g. return after an expired session) | data kept |
  | other account | all `switcher-advent:*` data deleted, new owner stored |
  | no owner yet (new device, or data saved before Phase 0) | existing data deleted, owner stored |
  | signed in, but tag missing or malformed | all data deleted, **no** owner stored (fail closed) |
  | not signed in | nothing read, nothing deleted (games and result pages are locked, the start page shows only the welcome screen) |

  Always kept: `switcher-advent:muted` (device setting) and keys outside the prefix (e.g. the prototype password gate).
- **Where it runs, before any read:** in the `/spiel` and `/ergebnis` layout routes during render (React renders the
  layout before the frozen game/result page below it, and those read storage only in effects or at game over). The
  tag arrives as loader data, which is also sent along with the server-rendered first page load (`beforeLoad` does not
  run again in the browser then). On the start page: after `getAuthStatus()` and before profile, scores and vouchers
  are read. Sign-in, sign-out and account switches are always full page loads, so `storage.ts` starts with empty memory.
- **Other tabs:** if another tab switches the account or logs out, open tabs reload and pass the guard again.

## 4b. Temporary switch: Switcher password screen off (password-protected test environments only)

Where the whole address is already password-protected — a tunnel with ngrok Basic Auth or the local password proxy,
or the Cloudflare preview with its server-side password gate (`docs/deployment.md` §4) — the prototype password
screen (`src/components/PasswordGate.tsx`) can be switched off with the **server-side** variable
`TEMP_DEPLOY_DISABLE_PASSWORD_GATE`.

- Only the exact value `true` switches it off; unset, empty, `false` or anything else → the screen is shown as before.
- The server reads it (`src/lib/password-gate-config.server.ts`, logs one warning while it is on) and the root route's
  loader passes only `{ disabled }` to the browser (`src/lib/password-gate-config.ts`, `src/routes/__root.tsx`); any
  error keeps the screen (fail closed). It is not a `VITE_` variable, so it never reaches the browser bundle.
- It works on any host name (unlike the local test mode) and saves no 30-day unlock, so the screen returns as soon as
  the variable is removed and the server restarted.
- **Not affected:** Shopify login, OAuth checks, sessions, the `/spiel` and `/ergebnis` guards and the account isolation
  never read this variable (`src/test/password-gate-bypass.test.tsx` checks both modes).
- Never set it in production or in Lovable Secrets.

## 4c. Player profile in the Shopify customer account (19.11.2026)

**Problem found in the first development-store test:** a new customer completed the welcome form («Whaler2026»),
logged out, logged in again with the same email — and saw the welcome form again. Cause: the profile was stored only
in `localStorage`, and logout deletes all account data on the device (§4, §4a — on purpose, for shared devices).
`localStorage` cannot fix this without breaking the isolation, and it never reaches other devices.

**Fix:** the profile is stored on the Shopify customer itself, in the customer metafield
**`custom.switcher_advent_profile`** (namespace `custom`, key `switcher_advent_profile`, type `json`; definition
created in the Shopify admin on 19.11.2026 with Customer Account API access «Read and write»), via the Customer
Account API. Content:
`{"v":1,"name":"Whaler2026","newsletter":false,"termsVersion":"2026-advent-1","termsAcceptedAt":"<ISO time>"}`.

- **Read (every login):** the callback queries `customer { id firstName metafield(namespace:"custom",
  key:"switcher_advent_profile") { value compareDigest } }` with the fresh access token. The profile goes into the session cookie and
  reaches the browser as `profile: { name, newsletter } | null` in the auth status — never the customer id.
- **Fail closed:** HTTP errors, GraphQL `errors` (also next to partial data, e.g. `ACCESS_DENIED` with
  `metafield: null`), missing fields → **no session** (`auth_error=profile`, or `unavailable`). An access problem is
  never treated as «new player», so a returning customer is never shown the form and never overwrites their
  profile. Only an explicitly empty metafield (`metafield: null` without errors) means «new player». A stored value
  in an unknown format counts as «no profile» (logged); saving then replaces exactly that value (compareDigest).
- **Onboarding cookie `__Host-sw_onboard` (new customers only):** holds the access token so the server can save the
  form. AES-256-GCM with its own HKDF purpose (`sw-onboarding-v1`), `HttpOnly`, `Secure`, `__Host-`,
  **`SameSite=Strict`**, lifetime **min(15 min, token `expires_in` − 60 s)** (under 60 s → no cookie, saving then asks
  for a new login), expiry also checked inside the sealed value, bound to the session's customer (`sub`; a cookie of
  customer A is rejected with B's session). Deleted **immediately after a successful save**, on every callback
  (returning customers never get one) and on logout. Not set for customers who already have a profile.
- **Save `POST /auth/profile`:** same-origin only (Origin = `APP_BASE_URL`, else `Sec-Fetch-Site: same-origin`;
  otherwise 403), `Content-Type: application/json` only (415), body ≤ 2 KB (413), valid session (401 `session`),
  valid onboarding cookie for this customer (401 `onboarding_expired`), name 2–20 characters after Unicode NFC and
  whitespace normalisation, no control/format characters (zero-width, bidi overrides), `newsletter` boolean,
  `terms: true` (400 `invalid`). Then the server re-reads the customer (for `ownerId` and in case another tab or
  device saved meanwhile — an existing profile is kept, never overwritten) and calls `metafieldsSet` with
  `compareDigest: null` (create only) or the digest of an unusable old value. Success only if Shopify returns the
  metafield without `userErrors`; then a new session cookie with the profile (same expiry) and the onboarding cookie
  is cleared. On any failure (502 `denied`/`failed`, 503 `unavailable`) the session and metafield stay unchanged and
  the onboarding cookie stays, so the customer can retry within its window. The browser never falls back to
  storing the profile locally.
- **Newsletter:** the checkbox is stored as a preference in the profile only. It does **not** subscribe the customer
  to Shopify email marketing (that needs an explicit consent decision by the client).
- **Old sessions** (format v1, before this change) are treated as invalid: such customers simply sign in once more.
- **Test customer «Whaler2026»:** has no profile in Shopify yet (it was only stored on the device), so they see
  the form once more; after that they are recognised.

## 5. Environment variables

See `.env.example` (names and placeholders only). Production (Lovable hosting): **Lovable Secrets**. Cloudflare
preview: Worker secrets (`docs/deployment.md` §3). Never `VITE_*`.

| Variable | Meaning |
|---|---|
| `SHOPIFY_STORE_DOMAIN` | e.g. `switcher-dev.myshopify.com` (no `https://`) |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID` | Headless → Customer Account API → Client ID |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET` | same page, Client secret (confidential client) |
| `APP_BASE_URL` | public HTTPS origin of the game, no path/slash; callback = `APP_BASE_URL/auth/callback` |
| `SESSION_SECRET` | ≥ 32 random characters (`openssl rand -base64 48`); rotating it logs everyone out |
| `SESSION_MAX_AGE_SECONDS` | optional, 300…2592000, default 604800 (7 days) |
| `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` | temporary, password-protected test environments only (tunnel, Cloudflare preview): `true` hides only the Switcher password screen (§4b); never in production |

## 6. Shopify configuration (manual, in the Shopify admin)

1. **Settings → Customer accounts:** use **customer accounts** (the new, passwordless accounts), not «legacy customer
   accounts». *(Open client question: which one the Switcher store uses.)*
2. **Sales channels → add «Headless»** (free Shopify app) → **Create storefront**.
3. In that storefront → **Customer Account API → Application setup / Manage**:
   - Client type: **Confidential**
   - **Callback URI(s):** `https://<APP_BASE_URL host>/auth/callback`
   - **Logout URI:** `https://<APP_BASE_URL host>/start` *(open question: Shopify may show this field only for Public
     clients; then check what logout O1 does)*
   - JavaScript origins: not needed (confidential client, no browser calls).
   - **Permissions:** customer **read and write** (`customer_read_customers`, `customer_write_customers` if listed
     under these names) — write is needed to save the player profile (§4c).
   - **Protected customer data:** if this page or the store asks for access to protected customer data (name), grant
     it. *(Shopify's docs describe this approval for apps; how it applies to the Headless channel must be checked in
     the admin.)*
3a. **Settings → Custom data → Customers → Add definition** (player profile, §4c):
   - **Created 19.11.2026:** namespace and key **`custom.switcher_advent_profile`**, type **JSON**. The code
     (`PROFILE_NAMESPACE` / `PROFILE_KEY` in `src/lib/auth/profile.ts`) must match it exactly — a different name means
     Shopify returns no profile and refuses the write.
   - **Customer Account API access: Read and write** (without it Shopify answers «Access denied»; the game then
     refuses the login / the save instead of losing the profile).
   - Storefront API access: not needed. Admin access as you prefer.
   - If the admin does not offer the Customer Account API access option, the definition has to be created once with
     the Admin GraphQL API (`metafieldDefinitionCreate` with `ownerType: CUSTOMER`, `namespace: "custom"`,
     `key: "switcher_advent_profile"`, `type: "json"`, `access: { customerAccount: READ_WRITE }`), run by the store owner.
   - The `custom` namespace can also be edited by staff in the admin (customer page → metafields). A value edited
     there must keep the JSON format of §4c; anything else counts as «no profile» and the customer fills in the
     welcome form once more (the new value then replaces the broken one).
4. Copy **Client ID** and **Client secret** into Lovable Secrets, the Worker secrets of the preview, or the local
   shell (§7) — never into the repo, chat, screenshots or documents.

**Values for the Cloudflare preview** (`APP_BASE_URL` = `https://switcher-advent-preview.pratapadi2005.workers.dev`):

| Field | Value |
|---|---|
| Callback URI | `https://switcher-advent-preview.pratapadi2005.workers.dev/auth/callback` |
| Logout URI (if offered) | `https://switcher-advent-preview.pratapadi2005.workers.dev/start` |

## 7. Development-store testing (partly done — status per case below)

Status values: **PASS** = carried out by hand against the real development store and observed as expected;
**PARTIAL** = some of the expected results were observed, the rest is still open; **OPEN** = not yet carried out
against Shopify. Automated mock tests (§8) never count as PASS here.

Prerequisites: a Shopify development store with steps §6.1–6.4 done, and an **HTTPS URL for the callback** — Shopify
does not accept `http://127.0.0.1`. Options (each needs explicit approval first): the Cloudflare preview (deployed
and live since 21.11.2026, `docs/deployment.md`), an HTTPS tunnel to the local dev server, or Lovable hosting with
the secrets set there.

Local run (values typed into the shell only, never saved in files):

```sh
SHOPIFY_STORE_DOMAIN=… SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID=… SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET=… \
APP_BASE_URL=https://<tunnel-host> SESSION_SECRET=… npx vite dev --host 127.0.0.1 --port 5199
```

(Without `VITE_LOCAL_GAME_BYPASS` — and via the tunnel host the bypass is inactive anyway.) The 20.11.2026 run used
port 5201 behind an ngrok HTTPS tunnel protected by Basic Auth, with the Switcher password screen switched off (§4b).

| # | Case | Expected | Status (20.11.2026) |
|---|---|---|---|
| L0 | Test server started with the real values, open `/start` | login button active, no «nicht eingerichtet» notice | **PASS** (implied: real sign-ins in §7a started from this button) |
| L1 | Existing customer signs in from `/spiel/tauchgang` redirect | first visit: «Willkommen!» form pre-filled with first name, terms required, then Tauchgang; returning: straight to Tauchgang | **PARTIAL** — welcome form after the first sign-in and return without form observed (§7a #3, #5); first-name pre-fill and forwarding to the requested game not yet recorded |
| R1 | Unknown email signs in | Shopify creates the customer (check admin → Customers), back in the game | **PASS** for sign-in and account creation (§7a #1, #2; customers confirmed in Shopify Admin, §7a #9); return to a requested game **OPEN** (see L1) |
| C1 | Cancel on Shopify's page | `/start` «Die Anmeldung wurde abgebrochen.» (if Shopify returns `access_denied`) | **OPEN** |
| X1 | Open `/auth/callback?code=x&state=y` directly | `/start` «ungültig», no session | **OPEN** |
| O1 | Logout in hub | Shopify session ended (next login asks for email again), `/start` «Du bist abgemeldet.» | **OPEN** |
| E1 | `SESSION_MAX_AGE_SECONDS=300`, wait 5 min, open a game | redirected, «Deine Anmeldung ist abgelaufen.» | **OPEN** |
| G1 | Signed out, open all four `/spiel/…` and `/ergebnis/…` directly; then signed in | signed out → `/start`; signed in → all four games load | **OPEN** |
| S1 | DevTools → cookies | only `__Host-sw_session` (and, for a new customer until the form is saved, `__Host-sw_onboard`, SameSite Strict), HttpOnly, Secure; no Shopify token or customer id in localStorage | **OPEN** |
| P1 | New customer: welcome form with a player name, terms accepted | game opens; Shopify admin → customer → metafield `custom.switcher_advent_profile` shows the JSON; `__Host-sw_onboard` is gone | **PARTIAL** — profile saved for both new customers (§7a #4, #7) and confirmed in the metafield in Shopify Admin (§7a #9); forwarding to a game and the deleted onboarding cookie in DevTools not yet recorded (both forms were opened from `/start`) |
| P2 | Same customer: sign in again with the **same email** | **no welcome form**; hub shows the saved name (or straight to the requested game) | **PASS** (§7a #5) |
| P3 | Same customer on another browser / private window | no welcome form, same name | **OPEN** |
| P4 | Different customer on the same device | own welcome form, nothing of the first customer visible | **PASS** for the profile and name (§7a #6, #7); scores/vouchers not checked (I1) |
| P7 | Switch back to the first customer after the second | first customer's name restored, nothing of the second customer's profile visible | **PASS** (§7a #8) |
| I1 | Account separation of local game data (scores, vouchers) between two customers on one device | the other customer's scores and vouchers never visible | **OPEN** (only the profile/name part is covered by P4/P7) |
| P5 | Definition temporarily without Customer Account API access (or write permission off) | login: «Dein Spielerprofil konnte gerade nicht geladen werden …» or saving: «Dein Profil konnte nicht gespeichert werden …»; nothing saved locally | **OPEN** |
| P6 | New customer waits > 15 min on the form, then submits | sent to login again, then the form appears again | **OPEN** |
| D1 | Observation, not a planned case: after the second customer saved the welcome form on `/start` (login started from the start page, no game requested), the app's error screen «This page didn't load» appeared | the hub with the new name | **PASS** — real-browser re-test 20.11.2026 in Chrome with English page translation on: a new customer (player name «TestPlayer3») and an existing customer («Whaler») signed in and reached the homepage without the error screen (§7a #10, #11). Background: the save itself succeeded (server 200, new session cookie, onboarding cookie deleted; no failed request). Cause (reproduced in the test environment): with Chrome page translation on, the start page reused the same hero `<h1>` for the welcome text and the hub; React then removed the bare text nodes «Vier Advente,» / «vier Spiele.», which the translation had already replaced → `NotFoundError` → root error screen. Also affected: a returning customer whose page was translated before the login status arrived, and a retry after a failed save. Fix: the two hero states have their own keys (`src/routes/start.tsx`), so React swaps whole elements; regression test `src/test/start-translation.test.tsx` (fails without the keys). No change to authentication or profile saving. |

### 7a. Manual development-store test, 20.11.2026

Carried out by hand by the project lead in their own browser against the real Shopify development store: local dev
server (127.0.0.1:5201) with the development store's configuration typed into the shell, reached through an ngrok
HTTPS tunnel protected by Basic Auth; code version = player profile in `custom.switcher_advent_profile` (§4c).
Evidence: the tester's observations; for the second customer additionally the tunnel's request log (status codes
only). No customer ids, emails, one-time codes, tokens or secrets were recorded.

| # | Scenario | Result | Case |
|---|---|---|---|
| 1 | A new Shopify customer signs in successfully through Shopify's hosted login page | **PASS** | R1 |
| 2 | Shopify creates the new customer account | **PASS** (confirmed in Shopify Admin, #9) | R1 |
| 3 | The new customer sees the game's «Willkommen!» form | **PASS** | L1, P1 |
| 4 | The welcome form saves the player's profile | **PASS** | P1 |
| 5 | The returning customer signs in without seeing the welcome form again | **PASS** | P2 |
| 6 | A second new customer gets a separate welcome form | **PASS** | P4 |
| 7 | The second customer's profile is saved | **PASS** | P1, P4 |
| 8 | Switching back to the first customer restores the correct player name and shows nothing of the second customer's profile | **PASS** | P7 |
| 9 | Independent check in Shopify Admin: both test customers exist, each with its own metafield `custom.switcher_advent_profile` — customer 1 player name «SnowStar», customer 2 «Whaler» — stored separately | **PASS** | R1, P1, P4 |
| 10 | D1 re-test, Chrome with English page translation on: a new customer (player name «TestPlayer3») signs in and reaches the homepage without the error screen | **PASS** | D1, R1 |
| 11 | D1 re-test, Chrome with English page translation on: the existing customer «Whaler» signs in and reaches the homepage without the error screen | **PASS** | D1, P2 |

**Note — independent confirmation of account creation:** the game only sees that Shopify signed the customer in.
To confirm independently that Shopify created the customer, open **Shopify Admin → Customers** and check that each
test email exists as a customer created at the time of the test, and on that customer's page that the metafield
`custom.switcher_advent_profile` holds the JSON of §4c. Done for this run on 20.11.2026 (#9).

Not covered by this run (still OPEN in §7): logout behaviour and the end of the Shopify session (O1), session
expiry (E1), cancelled login (C1), invalid callback (X1), cookie security (S1), forwarding to the originally
requested game (L1, P1), another browser (P3), protected game and result routes against the real store (G1),
local scores/vouchers separation between customers (I1), profile access denied (P5), the 15-minute onboarding
window (P6). The error screen observed after the second save (D1) is fixed and passed the real-browser re-test
(#10, #11).

### 7b. Cloudflare preview, 21.11.2026

Environment: Cloudflare Worker `switcher-advent-preview` (clean build of commit `bea87b8`), Worker secrets with the
store configuration entered by the owner, callback registered as in §6. **Confirmed by the project owner:** the
preview opens, the preview password works, and Shopify customer login works. No individual case of the table in §7
was recorded in detail for this run, so the statuses there are unchanged; the remaining OPEN cases can now be run on
the preview instead of a tunnel. Automated live checks of the password gate:
`_verification/cloudflare-password-gate-2026-11-21/REPORT.md` (project folder).

## 8. Automated tests (mock Shopify, no real store)

- `src/test/auth-core.test.ts`, `auth-flow.test.ts`, `game-access.test.tsx` (mock authorization server that signs
  real id_tokens and enforces PKCE): PKCE (RFC 7636 vector), state mismatch, missing/expired OAuth cookie, code
  injection, code reuse, cancel/error callbacks, session creation, expiry, tampering, logout (same/cross origin, GET),
  config fail-closed, return-path allow-list, unauthenticated/authenticated access to all four games, local bypass rules.
- Real dev server with dummy config (store `*.invalid`, throwaway secret): server 307 redirects for all four games,
  login error path, session cookie accepted and invisible to page JavaScript, all four games load with a session,
  logout clears the cookie, games locked again. Report: `_verification/shopify-auth-2026-11-17/`.
- **Production build, 21.11.2026** (the built Cloudflare Worker handler `.output/server/index.mjs`, called in-process
  with real HTTP requests; no network, fake configuration with an unreachable `*.invalid` store): 50/50 checks —
  all four `/spiel/…` and `/ergebnis/…` redirect to `/start` without a session (with and without configuration),
  forged session cookie rejected, `/auth/callback` without parameters / without OAuth cookie → «invalid», cancel →
  «cancelled» and both one-shot cookies cleared, logout and profile cross-origin → 403, GET → 405, no foreign
  `returnTo`, no sample leaderboard players or secret names in the page. This is automated evidence only; the
  real-store cases in §7 (X1, G1, C1, O1, …) stay **OPEN** until run against Shopify.
- Phase 0 (`account-isolation.test.ts` with the real `storage.ts` functions; `account-routes.test.tsx` with the real
  `/spiel`, `/ergebnis` and `/start` route code): customer A signs in / logs out; customer B on the same device sees
  none of A's profile, scores or vouchers, not even during the first render of the page below the layout; a
  returning customer keeps only their own data; the mute setting survives; a missing/invalid tag fails closed;
  other tabs react; the account tag is stable per customer and differs per customer/store/secret. A mutation
  check (isolation call removed) makes these tests fail.
- First-time flow (`auth-flow.test.ts`, `account-routes.test.tsx`): login from each game ends on
  `/start?returnTo=…`; the form appears with the first name and requires the terms; after submitting, the page is
  replaced by the requested game; a returning customer is forwarded at once; missing/invalid `returnTo`
  (external URLs, `//host`, `javascript:`, unknown games, query strings) stays on `/start`; signed-out visitors are
  neither shown the form nor forwarded. A mutation check (old direct redirect / forwards removed) makes them fail.

- Player profile (§4c, `profile-flow.test.ts` with a mock Customer Account API that keeps metafields per customer,
  enforces own-account `ownerId` and `compareDigest`; `account-routes.test.tsx` with the real start page):
  new customer → onboarding cookie (attributes, 15-min/`expires_in` limit, encryption, binding to the customer) →
  save → metafield content and `metafieldsSet` call → onboarding cookie deleted; **same customer logout → login →
  profile recognised, no form, no onboarding cookie**; **different customer → own empty profile, profiles stay
  separate**; read denied (`ACCESS_DENIED` next to partial data) → no session; write denied / userErrors /
  unavailable → error, nothing stored, retry works; replay after saving overwrites nothing; expired, tampered,
  foreign-purpose, foreign-secret and other-customer onboarding cookies rejected; cross-origin, non-JSON, oversized,
  invalid names/terms rejected; old v1 sessions invalid; no customer id, token or digest in any response, cookie or
  status. Mutation checks (profile ignored in the callback, local profile used again on the start page, GraphQL
  errors ignored, customer binding removed, cookie Lax, cookie not cleared) each make tests fail.

## 9. Remaining client dependencies

Done for the development store (20.11.2026): store access, Headless storefront and client, metafield definition,
tunnel test approval. Still needed:

- Production store: the client sets up Headless, the confidential client and the metafield definition
  `custom.switcher_advent_profile` (§6, §6.3a) — or gives staff access to do it.
- Answer: new customer accounts vs legacy customer accounts on the Switcher production store.
- Final game domain (for `APP_BASE_URL`, callback and logout URIs).
- Approval for the dress rehearsal on the production hosting (e.g. Lovable Secrets). The Cloudflare preview is a
  temporary review environment, not production.
- Decision whether the newsletter checkbox should become a real Shopify email-marketing consent (§4c).

## 10. Known limitations

- **No cross-device scores/vouchers, and data loss, until a database exists:** best scores, last scores and
  vouchers live only in this browser. Logging out, or another customer signing in on the device, **deletes** them
  permanently; the customer keeps their player profile (§4c) but scores and vouchers start again from zero (vouchers
  are the fixed codes from `games.ts`, so a code already shown can still be used). Rotating
  `SESSION_SECRET` changes all account tags and so also clears every device's game data once.
- **Not cleared without a logout click:** an expired session, a Shopify-side logout or closing the browser leave
  the data on the device. The app does not show it while nobody is signed in, and it is deleted as soon as a
  different customer signs in, but anyone using the browser's developer tools can still read it in the meantime.
- **Memory fallback:** if `localStorage` is blocked, `storage.ts` keeps data in memory for the current page load
  only; it cannot outlive that page load, so it needs no isolation.
- **`accountTag` is readable by page JavaScript** (it has to be, for the browser-side check): a stable pseudonymous
  identifier per customer that reveals nothing about the customer.
- **Game access is a gate, not anti-cheat:** the games run in the browser and scores/vouchers are local. Any real voucher
  issuance must later be validated server-side.
- **Stateless sessions:** a session cannot be revoked server-side before it expires (except by rotating
  `SESSION_SECRET`, which logs everyone out). Deleting a customer in Shopify does not end an existing game session.
- Starting login in two tabs at once: only the most recent attempt completes (the other shows «ungültig»).
- `/ergebnis/*` now requires sign-in like the games; `/ergebnis` alone or an unknown game redirects to `/start`.
- **Tested environments:** local dev server via tunnel (20.11.2026, §7a) and the Cloudflare preview (21.11.2026,
  §7b; there the Worker secrets reach the app as `process.env`). Not tested: Lovable hosting (including whether
  Lovable Secrets reach the Worker) and the production store.
- The start page's «Gesamtrangliste» (redesigned 20.11.2026) shows no data until a leaderboard database exists — no
  sample or invented rankings.
