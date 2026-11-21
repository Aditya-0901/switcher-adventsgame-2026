# Client handover — Switcher Adventsgame 2026

Status 21.11.2026. This page summarises the delivery; details are in the linked documents. Nothing here contains
secret values.

**Deployment state:** the temporary client-review preview <https://switcher-advent-preview.pratapadi2005.workers.dev/>
is **live** (Cloudflare Workers, shared review password handed out separately, Shopify customer login integrated —
[`deployment.md`](deployment.md)); **production is not deployed** (hosting route, domain and store: §8).

Labels: **IMPLEMENTED** = in the code and tested · **PLANNED** = designed, not built · **PENDING CLIENT DECISION** =
needs Switcher's answer.

## 1. What was built — IMPLEMENTED

- **Four games**, one per Advent Sunday: Tauchgang (29.11.), Farbenlager (06.12.), Geschenkturm (13.12.),
  Bescherung (20.12.2026). All four were play-tested and accepted by the client and are frozen (SHA-256 manifests;
  no gameplay, scoring or voucher change since acceptance). Desktop and mobile share one logical 390 × 844 stage
  that scales to the screen, so timing is identical on every device.
- **Homepage `/start`**: sign-in, first-visit welcome form, four game cards with a detail dialog, «Meine Gutscheine»,
  and the «Gesamtrangliste» area (shows «bald verfügbar» — see §7).
- **Shopify customer login** for existing and new customers, protected game and result pages, player profile
  stored in the Shopify customer account, per-customer separation of the data kept in the browser.
- **Documentation**: login architecture with flow diagrams, database schema plan and leaderboard logic.
- **Automated tests**: 45 test files, 690 tests (games, rules, storage, login, profile, account isolation,
  homepage, leaderboard).
- **Cloudflare preview** (21.11.2026): the unchanged build on Cloudflare Workers behind a server-side password gate
  (HttpOnly 12-hour gate cookie, strict rate limiting in a Durable Object, all pages, APIs and files protected, fail
  closed). Deployment tooling is kept outside the repository (`_tools/cloudflare-deploy/`). Gate verification: unit
  33/33, mutation 28/28, integration 53/53, Workers runtime 68/68, preflight passed, live checks passed.

## 2. How Shopify login works — IMPLEMENTED

Full detail and diagrams: [`shopify-auth.md`](shopify-auth.md).

- Shopify's **hosted login page** (Customer Account API, Headless channel, confidential client) authenticates the
  customer. An unknown email address makes Shopify create the customer account — the game has no registration page
  and never handles passwords.
- The game server exchanges the login code (OAuth 2.0 + PKCE), fully verifies Shopify's id_token (signature, issuer,
  audience, nonce, expiry) and sets an **encrypted, HttpOnly session cookie**. Tokens, the client secret and the
  Shopify customer id never reach the browser.
- First visit: the «Willkommen!» form (player name, terms) is saved in the customer metafield
  `custom.switcher_advent_profile`; returning customers skip it on every device.
- `/spiel/*` and `/ergebnis/*` are checked **on the server**; without a session they redirect to the homepage.
- Tested by hand against the Shopify development store on 20.11.2026 (11 scenarios PASS: new customer, account
  creation, welcome form, returning customer, second customer, switching back, Admin check, translated browser).
  Cases still to run against a real store (logout, session expiry, cancel, cookies, …) are listed in
  [`shopify-auth.md`](shopify-auth.md) §7 as OPEN.
- On the Cloudflare preview the project owner confirmed on 21.11.2026 that Shopify customer login works. Callback:
  `https://switcher-advent-preview.pratapadi2005.workers.dev/auth/callback`; post-logout redirect:
  `https://switcher-advent-preview.pratapadi2005.workers.dev/start`.

## 3. Running the project locally

Requirements: Node.js and npm. Full command list: [`operations.md`](operations.md) §1.

```sh
npm install
VITE_LOCAL_GAME_BYPASS=true npm run dev   # local test mode: simulated login, local dev server only
npm test                                  # all tests
npm run build                             # production build → .output/
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json   # type check
```

With a real Shopify store, set the variables of §4 in the shell (local) or in Lovable Secrets (hosted).
Shopify only accepts an HTTPS callback, so a local test needs a password-protected HTTPS tunnel
([`operations.md`](operations.md) §7).

## 4. Environment variables Switcher must provide

Names only (placeholders in [`.env.example`](../.env.example)). All are **server-side**; never prefix them with
`VITE_`, never commit them.

| Name | Secret | Content |
|---|---|---|
| `SHOPIFY_STORE_DOMAIN` | no | `<store>.myshopify.com` |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID` | no | Headless → Customer Account API → client ID (confidential) |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET` | **yes** | the matching client secret |
| `APP_BASE_URL` | no | final HTTPS address of the game, no path |
| `SESSION_SECRET` | **yes** | ≥ 32 random characters, new per environment |
| `SESSION_MAX_AGE_SECONDS` | no | optional, default 7 days |

Missing or placeholder values make the login show «nicht eingerichtet» and keep all games locked (fail closed).
Shopify admin set-up steps: [`shopify-auth.md`](shopify-auth.md) §6. The Cloudflare preview additionally uses the
Worker secrets `PREVIEW_PASSWORD` and `PREVIEW_GATE_SECRET` (password gate, preview only —
[`deployment.md`](deployment.md) §3).

## 5. Database design — PLANNED, not connected

Plan: [`database-schema.md`](database-schema.md) (tables, keys, constraints, indexes, Row-Level Security, ER diagram).

- Players are identified by the verified Shopify login (`shop_domain` + a pseudonymous HMAC of the Shopify
  subject), not by Supabase Auth.
- **Server-only access**: the browser never talks to the database; the service-role key stays in server secrets;
  RLS on every table with no public policies, grants revoked.
- Tables: seasons, game windows, players, game runs (one-time run tokens, duplicate-safe submission), best scores,
  vouchers, blocked players, optional leaderboard snapshots.
- Reviewed against the reference schema Switcher supplied (another project, Supabase Auth): useful patterns adopted,
  nothing copied, no SQL executed (§15 of the plan).

## 6. Why Supabase is not connected yet

The brief asked for the database and leaderboard as a **plan**. Connecting it needs decisions only Switcher can make
first — hosting (Lovable Cloud or own Supabase project), data region, retention, voucher policy, leaderboard rules —
and schema changes in this Lovable project must be made through Lovable. Until then scores, best scores and vouchers
are stored in the player's browser per device (separated per customer account).

## 7. Leaderboard after the backend exists

Rules: [`leaderboard-logic.md`](leaderboard-logic.md).

- **Today:** the homepage shows «Die Rangliste ist bald verfügbar» — no invented players, and local scores are never
  shown as a global ranking. A signed-in player sees only their own rank points.
- **Later:** the server accepts a score only for a run it started (single-use token), keeps each player's best score
  per game, and ranks with the existing formulas `rankPoints` / `totalRankPoints` (each game normalised to its 30 %
  voucher threshold = 1000 points, max. 1200 per game) — raw scores are never summed. Ties share a place (1, 2, 2, 4).
  The finished UI (podium, top 10 + own row, movement arrows) is already built and tested with these states.

## 8. Decisions Switcher still has to make

Full checklist: [`leaderboard-logic.md`](leaderboard-logic.md) §C (C1–C16) and [`operations.md`](operations.md) §8.

- Hosting route, final domain, production Shopify store set-up (or staff access); new vs legacy customer accounts.
- Whether the prototype password screen stays at launch.
- Voucher codes: fixed `WAL{advent}-{pct}` (today, shareable) or unique Shopify discount codes.
- Database: needed for launch or not; hosting, region, retention, deletion process.
- Leaderboard: overall and/or per game, time window, size, opt-in/out, moderation, prizes and tie-break, rules
  freeze during the campaign.
- Privacy notice / terms texts; newsletter checkbox as preference or real marketing consent.
- Visual approval of the homepage.

## 9. Access to the code

- Private GitHub repository `Aditya-0901/switcher-adventsgame-2026`, branch `main`.
- Access is by invitation to the GitHub account **Seva781**; the invitation has to be accepted on github.com
  (notification e-mail or <https://github.com/notifications>) before the repository is visible.
- The repository contains no secrets (`.env` files are ignored; only `.env.example` with placeholders).

## 10. Required before production launch

From the launch checklist ([`operations.md`](operations.md) §8):

1. Hosting decided and code connected to the Lovable project; final domain; callback and logout URIs registered.
2. Production Shopify store configured (Headless, confidential client, metafield definition with Customer Account
   API read + write).
3. Secrets entered in the production hosting (e.g. Lovable Secrets); dress rehearsal there (login, new + returning
   customer, logout, protected games, sounds).
4. Remaining real-store test cases run ([`shopify-auth.md`](shopify-auth.md) §7).
5. Decisions of §8 applied (password screen, vouchers, privacy texts, database/leaderboard).
6. Real-device check (iPhone + Android) of all four games; tests, type check and build green; frozen hashes OK;
   `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` not set in production.
