# Deployment — Cloudflare Workers client-review preview

Status 21.11.2026. This guide describes the **temporary, password-protected client-review preview**, which is
**deployed and live**. **Production is not deployed**: production hosting, domain and Shopify store are still
**PENDING CLIENT DECISION** ([`operations.md`](operations.md) §4.2). Safe to share: it contains variable **names** only,
never values.

| | |
|---|---|
| Preview URL | <https://switcher-advent-preview.pratapadi2005.workers.dev/> |
| Hosting | Cloudflare Workers, `workers.dev` address only (no custom domain, per-version preview URLs disabled) |
| Worker name | `switcher-advent-preview` |
| Application code | this repository, commit `bea87b8` (built unchanged; see §2) |
| Deployment tooling | `_tools/cloudflare-deploy/` in the project folder — **outside this repository**, never committed |
| Detailed operator runbook | `_tools/cloudflare-deploy/RUNBOOK.md` · rollback: `_tools/cloudflare-deploy/ROLLBACK.md` |
| Verification record | `_verification/cloudflare-password-gate-2026-11-21/REPORT.md` (project folder) |

## 1. Repository vs. deployment tooling

```text
Advent-Game-Client-Project/
├── 05_Quellcode/                 ← this Git repository: the application (games, homepage, Shopify login)
├── _tools/cloudflare-deploy/     ← deploy-only tooling (NOT in Git): password gate, wrangler.jsonc, scripts, tests
├── _verification/                ← verification reports (NOT in Git)
└── _backups/                     ← pre-change snapshots and freeze manifests (NOT in Git)
```

- The **application** knows nothing about the preview password gate. It is built from a clean `git archive` of the
  approved commit and deployed unchanged, apart from the two stage-time steps in §2.
- The **tooling** wraps that build in a Worker entry with the password gate, adds the original sound files and holds
  the Cloudflare configuration. It is kept outside the repository so that Lovable sync, the production setup and the
  frozen games are not affected by preview-only code.
- Changing the preview never requires a commit in this repository; changing the application requires a new commit,
  a new clean build and a new deployment of the tooling.

## 2. What is deployed

```mermaid
flowchart LR
    V["Visitor (browser)"] -->|"every request"| GATE["Password gate<br/>gate-entry.mjs · gate-core.mjs"]
    GATE -->|"no valid gate cookie"| PW["401 Switcher password screen<br/>or 401 text (assets, API)"]
    GATE -->|"POST /__sw-gate"| LIM[("Durable Object<br/>GateLimiter")]
    GATE -->|"valid gate cookie"| APP["Unchanged app build<br/>TanStack Start Worker (.output/server)"]
    GATE -->|"valid cookie, /__l5e/…mp3"| ASSETS[("Static assets<br/>.output/public + 10 original MP3s")]
    APP --> ASSETS
    APP -->|"OAuth 2.0 + PKCE, GraphQL"| SH["Shopify Customer Account API"]
```

| Part | Source |
|---|---|
| Worker entry + password gate | `_tools/cloudflare-deploy/src/gate-entry.mjs`, `gate-core.mjs`; logo module generated at stage time |
| Application server | `.output/server` of the clean build of `bea87b8` (Nitro preset `cloudflare-module`, no source maps) |
| Static files | `.output/public` of the same build + the 10 original music/ambience/effect MP3s (byte-verified copies of the uploaded files, served under the same `/__l5e/assets-v1/…` paths the app requests) |
| Stage-time change 1 | the SHA-256 constant of the app's client-side `PasswordGate.tsx` is replaced by 64 zeros in the two built files that contain it, so no password hash reaches any browser (that screen is hidden in this deployment, see §4) |
| Stage-time change 2 | `_headers`: long-term caching for the immutable sound URLs |

The stage step (`scripts/stage.mjs`) refuses to continue if the build output changed since it was tested, if the
sound files do not match their recorded hashes, if any source map / `.env` / key file is present, or if a
secret-looking string is found.

## 3. Configuration (names only)

`_tools/cloudflare-deploy/wrangler.jsonc` (contains no secrets):

| Setting | Value / purpose |
|---|---|
| `main` | `stage/worker/gate-entry.mjs` (the gate is the entry point) |
| `assets.run_worker_first` | `true` — static files are never served without passing the gate |
| `workers_dev` / `preview_urls` | `true` / `false` — one stable address, no extra per-version URLs |
| `durable_objects` | binding `GATE_LIMITER` → class `GateLimiter` (SQLite-backed, migration `v1`) |
| `compatibility_flags` | `nodejs_compat` (secrets and vars reach the app as `process.env`) |
| `observability` | Workers Logs on; the gate logs short reason codes only |

Variables (not secret): `APP_BASE_URL` = `https://switcher-advent-preview.pratapadi2005.workers.dev`,
`TEMP_DEPLOY_DISABLE_PASSWORD_GATE` = `true` (hides only the app's client-side prototype screen; the server-side
gate replaces it here — Shopify login and game protection never read this variable).

Worker **secrets** (encrypted at Cloudflare, write-only, set with `wrangler secret put`):

| Secret | Used by | Content |
|---|---|---|
| `PREVIEW_PASSWORD` | password gate | the shared review password (≥ 8 characters), typed by the owner |
| `PREVIEW_GATE_SECRET` | password gate | random key (≥ 32 characters) for password comparison and gate-cookie signatures; generated and piped, never displayed |
| `SHOPIFY_STORE_DOMAIN` | Shopify login | store domain, typed by the owner |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID` | Shopify login | Headless → Customer Account API client ID |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET` | Shopify login | matching confidential client secret |
| `SESSION_SECRET` | Shopify login | random, ≥ 32 characters, own value for this environment; generated and piped |

`SESSION_MAX_AGE_SECONDS` is not set (default 7 days). `VITE_LOCAL_GAME_BYPASS` is never set (preflight refuses it,
and it only works on a local dev server anyway).

## 4. Security model of the preview

Two independent layers:

1. **Preview password gate** (Cloudflare Worker, tooling) — decides whether a visitor may see anything at all.
2. **Shopify customer login** (application, [`shopify-auth.md`](shopify-auth.md)) — decides who the player is and
   protects `/spiel/*` and `/ergebnis/*`.

The shared preview password is **not** a Shopify credential and gives no customer access; a Shopify login does not
bypass the preview password.

Password gate details (`gate-core.mjs`):

- **Everything is gated:** pages, game routes, results, `/auth/*`, server functions, JavaScript, images, sounds,
  `favicon.ico`, `robots.txt`. Page navigations without a valid gate cookie get the Switcher-branded password screen
  (HTTP 401); all other requests get `401 Unauthorized`.
- **Server-side verification:** the screen is rendered by the Worker; the form posts to `POST /__sw-gate`. The input
  is compared with `PREVIEW_PASSWORD` as HMAC-SHA-256 digests in constant time. Neither the password nor a hash of
  it is ever sent to the browser.
- **Gate cookie:** `__Host-sw_gate`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age` 12 hours; value =
  expiry + random id + HMAC signature. The signing key is derived from both gate secrets, so changing either one
  invalidates every cookie. Expired, forged, tampered or far-future cookies are rejected. The gate removes its
  cookie before a request reaches the app.
- **Rate limiting (strict, Durable Object `GateLimiter`):** every login attempt is counted *before* the password is
  checked — 5 attempts per IP address per 10 minutes and 50 attempts in total per 10 minutes; a correct password
  resets that IP's counter. Over the limit → `429` with `Retry-After`, even for the correct password. Parallel
  attempts are counted atomically. (Cloudflare's rate-limit binding was not used: its counters are approximate and
  per location.) Consequence: someone guessing from many addresses can block *new* logins for up to 10 minutes;
  visitors who already have a gate cookie are not affected.
- **Same-origin login only:** a real `Origin` must equal the preview origin; when the browser sends `Origin: null`
  or none, `Sec-Fetch-Site` must be `same-origin` or absent. Cross-site posts → `403`. Body ≤ 4 KB, form encoding only,
  `next` limited to same-site paths (no open redirect).
- **Fail closed:** missing or too-short `PREVIEW_PASSWORD` / `PREVIEW_GATE_SECRET`, password equal to the secret,
  or a missing limiter binding → `503` for every URL. A limiter error → `429` (no login).
- **Response headers on gate responses:** `Cache-Control: no-store`, `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Robots-Tag: noindex, nofollow`, strict CSP
  with a hash for the one inline script.
- **Logs:** reason codes only (`denied: no_cookie`, `login: wrong_password`, …) — never passwords, cookies or IPs.

Gate logout (clears only the gate cookie): `/__sw-gate/logout`.

## 5. Shopify configuration for the preview

In the Shopify store whose values are in the Worker secrets (intended: the development store) → Headless →
Customer Account API → Application setup:

| Field | Value |
|---|---|
| Callback URI | `https://switcher-advent-preview.pratapadi2005.workers.dev/auth/callback` |
| Logout URI (if Shopify offers the field for the client type) | `https://switcher-advent-preview.pratapadi2005.workers.dev/start` |
| JavaScript origins | not needed (confidential client, no browser calls to Shopify) |

The application derives both from `APP_BASE_URL` (`redirectUri = APP_BASE_URL + /auth/callback`,
`postLogoutRedirectUri = APP_BASE_URL + /start`, `src/lib/auth/config.server.ts`). Keep other callback entries (e.g.
earlier tunnel tests) only as long as they are needed. The production store is not touched by the preview.

## 6. Deploying (operator steps)

All commands run in `_tools/cloudflare-deploy/` with the pinned Wrangler 4.165.0
(`node node_modules\wrangler\bin\wrangler.js …`; `npx wrangler` could fetch a different version). Run heavy checks
one at a time on a low-memory machine.

1. **Prerequisites:** Node.js ≥ 22.12, a Cloudflare account with a `workers.dev` subdomain, `npm install` in the tooling
   folder, and the frozen-game manifests in `_backups/FROZEN-ALL-FOUR-20261117-032526/`.
2. **Wrangler authentication (owner, once):** `wrangler login` (browser consent), check with `wrangler whoami`.
3. **Clean build of the approved commit:** `node scripts/build-clean.mjs` — `git archive` of the commit, frozen-hash
   check, type check, full Vitest suite, production build (records `build/BUILD.json`).
4. **Original sounds:** `node scripts/fetch-sounds.mjs` (size, MD5/ETag and MP3 header verified).
5. **Stage:** `node scripts/stage.mjs` (§2).
6. **Tests:** `node --test test/gate-core.test.mjs` · `node scripts/mutation-gate.mjs` ·
   `node --test test/stage-integration.test.mjs` · `node scripts/workerd-smoke.mjs` (local `wrangler dev`, nothing sent
   to Cloudflare; the real config without secrets must answer 503 everywhere).
7. **Deploy:** `node scripts/deploy.mjs --confirm-deploy` — runs `scripts/preflight.mjs` first (repo clean at the
   approved commit, frozen hashes, config safety, staged files = tested files, client hash neutralised, no source maps,
   `wrangler deploy --dry-run` and upload size) and refuses to deploy unless it ends with `PREFLIGHT OK`.
8. **Secrets** (first deployment only; they persist across deployments):
   - generated and piped, never shown: `PREVIEW_GATE_SECRET`, `SESSION_SECRET`;
   - typed by the owner at Wrangler's hidden prompt in their own terminal: `PREVIEW_PASSWORD`, `SHOPIFY_STORE_DOMAIN`,
     `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID`, `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET`;
   - check names only: `wrangler secret list`. Each `secret put` deploys a new version immediately.
   Never put a value in a file, chat, screenshot or this repository.
9. **Shopify:** register the callback (§5).

## 7. Verifying a deployment

Without the password (safe to automate; keep wrong-password probes to one or two — the owner may share the IP and
would be locked out for 10 minutes):

- `GET /` → 401 password screen; `Referrer-Policy: same-origin`.
- `/start`, the four `/spiel/…`, `/ergebnis/…`, `/auth/callback`, `/auth/login` → 401 screen; JavaScript bundle,
  images, MP3s, `favicon.ico`, `robots.txt`, `/auth/profile` → 401.
- Wrong password → 401 «Passwort falsch.», no cookie; cross-site post → 403; forged gate cookie → 401.

With the password (owner / reviewers): correct password → homepage; Shopify login as new and as returning customer;
the four games to their results; phone and desktop; Workers Logs without exceptions.

## 8. Disabling or rolling back the preview

Details: `_tools/cloudflare-deploy/ROLLBACK.md`. Nothing in this repository, Lovable or the production store has to
be reverted.

| Goal | Action | Effect |
|---|---|---|
| Close the preview at once | `wrangler secret delete PREVIEW_GATE_SECRET` | every URL → 503 (fail closed) |
| Change the shared password | `wrangler secret put PREVIEW_PASSWORD` | all gate cookies become invalid |
| Bad new version | `wrangler deployments list` → `wrangler rollback <version-id>` | previous version live within seconds |
| Take the address offline | Cloudflare dashboard → Worker → Settings → Domains & Routes → `workers.dev` → Disable | URL stops answering |
| Remove completely | `wrangler delete switcher-advent-preview` | Worker, versions, secrets and limiter storage removed |
| Shopify clean-up | remove the preview callback / logout URI from the store's Customer Account API settings | preview login stops |
| Suspected leak | rotate the Shopify client secret (coordinate with other environments) and `SESSION_SECRET` | old values useless; everyone logged out |

## 9. Moving from preview to production (open)

The preview proves the build runs on Cloudflare Workers with secrets as `process.env`. Production still needs:
the hosting route decision (Lovable-managed or own Cloudflare account), final domain, production Shopify store setup,
a decision on the password screen, and the checklist in [`operations.md`](operations.md) §8. The preview-only pieces
(password gate, `TEMP_DEPLOY_DISABLE_PASSWORD_GATE`, stage-time hash replacement) are not part of a production plan
unless the client decides so.
