# Operations — development, secrets, testing, hosting and launch

Status 21.11.2026. Everything marked **PENDING CLIENT DECISION** has not been decided yet; do not treat it as set.
Never write secret values into this repository, documents, chat or screenshots.

## 1. Local development and tests

Requirements: Node.js and npm.

| Task | Command |
|---|---|
| Install | `npm install` |
| Dev server | `npm run dev` |
| All tests (Vitest) | `npm test` |
| One test file | `npm test -- src/test/<file>.test.ts` |
| Type check | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` (no npm script; `npx tsc` resolves to a wrong package) |
| Lint (ESLint incl. Prettier) | `npm run lint` — on changed files: `npx eslint <files>` |
| Format check | `npx prettier --check <files>` (never reformat frozen files) |
| Production build | `npm run build` (output: `.output/`) |

Notes:
- `npm run lint` reports Prettier formatting differences in older and frozen files; there are no rule violations.
  Check changed files only.
- On a machine with little free memory, run browser checks one at a time.

### Local test mode (no Shopify)
`VITE_LOCAL_GAME_BYPASS=true npm run dev` simulates a login. Active only on the dev server (`import.meta.env.DEV`)
and only on a local host; never through a tunnel or in a production build.

### Frozen games — check after every change
The four games are frozen. Their files and assets are listed with SHA-256 hashes in the freeze manifests in the
project folder (outside the repository): `_backups/FROZEN-ALL-FOUR-20261117-032526/`
(`tauchgang-frozen`, `farbenlager-frozen`, `geschenkturm-frozen`, `bescherung-frozen`, `shared-baseline`,
`assets-all` `.sha256`). From `05_Quellcode`:

```sh
for f in tauchgang-frozen farbenlager-frozen geschenkturm-frozen bescherung-frozen shared-baseline assets-all; do
  sha256sum -c --quiet "../_backups/FROZEN-ALL-FOUR-20261117-032526/$f.sha256" && echo "$f OK"
done
```

## 2. Environment variables (names only)

Listed in `.env.example` with placeholders. Details: `docs/shopify-auth.md` §5. All are **server-only**; never
prefix them with `VITE_` (that would put them into the browser bundle).

| Name | Required | Secret | Meaning |
|---|---|---|---|
| `SHOPIFY_STORE_DOMAIN` | yes | no | `<store>.myshopify.com`, without `https://` |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID` | yes | no | Headless → Customer Account API client ID |
| `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET` | yes | **yes** | confidential client secret |
| `APP_BASE_URL` | yes | no | public HTTPS origin of the game, no path, no trailing slash |
| `SESSION_SECRET` | yes | **yes** | ≥ 32 random characters, new per environment |
| `SESSION_MAX_AGE_SECONDS` | no | no | session lifetime, default 604800 (7 days) |
| `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` | no | no | password-protected tunnel tests and the Cloudflare preview only (§5); never in production |

If a required value is missing or still a placeholder, login shows «nicht eingerichtet» and all games stay locked
(fail closed).

## 3. Secrets

- **Hosted environment (production, Lovable):** only in **Lovable Secrets**. That Lovable Secrets reach the hosted
  server is not yet confirmed (no Lovable-hosted test yet).
- **Cloudflare preview:** encrypted Worker secrets set with `wrangler secret put` (names in `docs/deployment.md` §3);
  values are typed by the owner or generated and piped, never displayed. On the preview the secrets reach the app as
  `process.env` — confirmed by the owner's working Shopify login on 21.11.2026.
- **Local / tunnel test:** typed into the shell of the test server only, for the duration of the test; never saved in
  a file.
- **Rotation / leak:** replace the client secret in Shopify Headless (or create a new client); change
  `SESSION_SECRET` — this logs everyone out and also clears every device's local game data once.

## 4. Hosting and deployment

### 4.1 Cloudflare preview — deployed and live (temporary)

- Client-review / testing environment since 21.11.2026: Cloudflare Workers, Worker `switcher-advent-preview`,
  <https://switcher-advent-preview.pratapadi2005.workers.dev/>, behind a server-side password gate.
- Built from a local clean export of commit `bea87b8` and deployed from the tooling in `_tools/cloudflare-deploy/`
  (outside this repository); serves byte-verified copies of the 10 original sound files under the same paths as the
  Lovable host. Guide: `docs/deployment.md`.

### 4.2 Production — not deployed (PENDING CLIENT DECISION)

- The project is a Lovable project (TanStack Start; production target per Lovable: Cloudflare Worker). Uploaded music
  and sound effects are served by the Lovable host (locally the synthesized fallback plays).
- **Source code:** since 20.11.2026 in the **private** GitHub repository `Aditya-0901/switcher-adventsgame-2026`
  (branch `main`); no automatic deployment is connected to it. Whether and how this repository is connected to the
  Lovable project (per `AGENTS.md`: never force-push or rewrite published history once connected) —
  **PENDING CLIENT DECISION**.
- Production Shopify store setup (customer accounts version, Headless storefront, confidential client, metafield
  definition `custom.switcher_advent_profile` with Customer Account API read + write, permissions) —
  **PENDING CLIENT DECISION** (client or staff access). Steps: `docs/shopify-auth.md` §6.
- Dress rehearsal on the production hosting before launch: planned, needs approval. Final domain and the other launch
  steps: checklist §8.1.

## 5. Password screen

- `src/components/PasswordGate.tsx` is a client-side prototype gate (stores only a SHA-256 hash; not real security).
- `TEMP_DEPLOY_DISABLE_PASSWORD_GATE=true` (exact value; server-only) hides it where something else protects the
  whole address: password-protected tunnel tests, and the Cloudflare preview, whose server-side password gate protects
  every page, API route and file (password as Worker secret, 12-hour HttpOnly cookie, strict rate limit —
  `docs/deployment.md` §4; the client-side screen's hash is blanked out of the deployed bundle). It does not affect
  Shopify login or game protection.
- Whether the screen stays for the public launch (or a soft launch) — **PENDING CLIENT DECISION**.

## 6. Rollback

- **Today (local only):** every change has a snapshot folder `_backups/<name>-before-<timestamp>/` in the project
  folder with the original files, `checkpoint.sha256` and `ROLLBACK.md` (which files to copy back). Verification
  records are in `_verification/<topic>-<date>/REPORT.md`.
- **Cloudflare preview:** `wrangler rollback` to an earlier version, close it at once by deleting the
  `PREVIEW_GATE_SECRET` secret (every URL → 503), or delete the Worker — `docs/deployment.md` §8 and
  `_tools/cloudflare-deploy/ROLLBACK.md`.
- **Production (once set up):** rollback via git history / Lovable versions — procedure **PENDING CLIENT DECISION**
  (depends on §4.2).
- Rolling back `SESSION_SECRET` or Shopify settings logs users out; coordinate with the client.

## 7. Tunnel testing against a Shopify development store

Used on 19./20.11.2026 (local dev server port 5201 + ngrok).

1. Choose a free port, start the dev server bound to `127.0.0.1` with the development-store values typed into the
   shell (§2), `APP_BASE_URL=https://<tunnel host>` and, if needed, `TEMP_DEPLOY_DISABLE_PASSWORD_GATE=true`.
   Vite rejects unknown host names (403) unless the tunnel host is allowed via
   `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=<tunnel host>`.
2. Start the tunnel **with password protection** (ngrok with a traffic-policy file that enforces Basic Auth, or —
   since 21.11.2026 — a local server-side password proxy in front of the dev server, kept outside this repository).
   Check: a request without the password must never reach the game.
3. Register `https://<tunnel host>/auth/callback` as callback URI in the Headless Customer Account API settings. A free
   tunnel address changes on restart → register again and update `APP_BASE_URL`.
4. Run the cases in `docs/shopify-auth.md` §7; record results there and in the checklist docs.
5. **Clean-up (always):** stop the tunnel and the dev server; delete the tunnel's local config/credentials file;
   close the shell (removes the typed variables); remove the test callback URI from Headless if no longer needed.

## 8. Launch checklist

### 8.1 Production launch — before the first game (29.11.2026)

- [ ] Hosting route decided and code transferred (§4.2) — PENDING CLIENT DECISION
- [ ] Final domain set; `APP_BASE_URL`, callback and logout URIs registered — PENDING CLIENT DECISION
- [ ] Production Shopify store configured (`docs/shopify-auth.md` §6, §6.3a) — PENDING CLIENT DECISION
- [ ] Secrets in the production hosting (e.g. Lovable Secrets); production shows the login as configured
- [ ] Dress rehearsal on the production hosting: login, new customer + welcome form, returning customer, logout,
  protected games, sounds
- [ ] Remaining OPEN cases in `docs/shopify-auth.md` §7 run (logout, session expiry, cancel, cookies, routes, …)
- [ ] Password screen decision applied — PENDING CLIENT DECISION
- [ ] Voucher code policy confirmed (today: fixed codes `WAL{advent}-{pct}`) — PENDING CLIENT DECISION
- [ ] Privacy notice / terms texts mention the Switcher login and player profile — PENDING CLIENT DECISION
- [ ] Game database / leaderboard: required at launch or not — PENDING CLIENT DECISION
- [ ] Homepage visually approved by the client and frozen — PENDING CLIENT DECISION
- [ ] Real-device check (iPhone + Android) of all four games
- [ ] Full test suite, type check, production build green; frozen hashes OK
- [ ] `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` not set anywhere in production; no test tunnel running

### 8.2 Temporary Cloudflare preview at launch

- [ ] Decide whether the preview stays for review or is closed / deleted; if closed, remove its callback URI from
  Shopify (`docs/deployment.md` §8)

Each following Advent Sunday (06.12., 13.12., 20.12.2026): the current game is selected by date
(`currentGame()` in `src/game/games.ts`); check the homepage marks the right game as «Aktuell».

## 9. Monitoring

Errors caught by the root error boundary are reported through Lovable's error reporting
(`src/lib/lovable-error-reporting.ts`). Server logs from the login contain only location and error code
(`[auth] …`), never tokens, emails or customer ids.
