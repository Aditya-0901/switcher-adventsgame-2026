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
| `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` | no | no | tunnel tests only (§5); never in production |

If a required value is missing or still a placeholder, login shows «nicht eingerichtet» and all games stay locked
(fail closed).

## 3. Secrets

- **Hosted environment:** only in **Lovable Secrets**. That the secrets reach the hosted server is not yet confirmed
  (first hosted-preview test).
- **Local / tunnel test:** typed into the shell of the test server only, for the duration of the test; never saved in
  a file.
- **Rotation / leak:** replace the client secret in Shopify Headless (or create a new client); change
  `SESSION_SECRET` — this logs everyone out and also clears every device's local game data once.

## 4. Hosting and deployment — PENDING CLIENT DECISION

- The project is a Lovable project (TanStack Start; production target per Lovable: Cloudflare Worker).
- **Source code:** since 20.11.2026 the project is in the **private** GitHub repository
  `Aditya-0901/switcher-adventsgame-2026` (branch `main`). Nothing is deployed from it. Whether and how this repository
  is connected to the Lovable project (per `AGENTS.md`: never force-push or rewrite published history once
  connected) — **PENDING CLIENT DECISION**.
- Final domain (needed for `APP_BASE_URL`, Shopify callback and logout URLs) — **PENDING CLIENT DECISION**.
- Production Shopify store setup (customer accounts version, Headless storefront, confidential client, metafield
  definition `custom.switcher_advent_profile` with Customer Account API read + write, permissions) —
  **PENDING CLIENT DECISION** (client or staff access). Steps: `docs/shopify-auth.md` §6.
- Uploaded music and sound effects are served by the Lovable host; they can only be verified there (locally the
  synthesized fallback plays).
- Hosted-preview dress rehearsal before production: planned, needs approval.

## 5. Password screen

- `src/components/PasswordGate.tsx` is a client-side prototype gate (stores only a SHA-256 hash; not real security).
- `TEMP_DEPLOY_DISABLE_PASSWORD_GATE=true` (exact value; server-only) hides it — for tunnel tests where the tunnel
  itself is password-protected. It does not affect Shopify login or game protection.
- Whether the screen stays for the public launch (or a soft launch) — **PENDING CLIENT DECISION**.

## 6. Rollback

- **Today (local only):** every change has a snapshot folder `_backups/<name>-before-<timestamp>/` in the project
  folder with the original files, `checkpoint.sha256` and `ROLLBACK.md` (which files to copy back). Verification
  records are in `_verification/<topic>-<date>/REPORT.md`.
- **After hosting is set up:** rollback via git history / Lovable versions — procedure **PENDING CLIENT DECISION**
  (depends on §4).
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

Before the first game (29.11.2026):

- [ ] Hosting route decided and code transferred (§4) — PENDING CLIENT DECISION
- [ ] Final domain set; `APP_BASE_URL`, callback and logout URIs registered — PENDING CLIENT DECISION
- [ ] Production Shopify store configured (`docs/shopify-auth.md` §6, §6.3a) — PENDING CLIENT DECISION
- [ ] Secrets in Lovable Secrets; hosted preview shows the login as configured
- [ ] Hosted-preview dress rehearsal: login, new customer + welcome form, returning customer, logout, protected games,
      sounds
- [ ] Remaining OPEN cases in `docs/shopify-auth.md` §7 run (logout, session expiry, cancel, cookies, routes, …)
- [ ] Password screen decision applied — PENDING CLIENT DECISION
- [ ] Voucher code policy confirmed (today: fixed codes `WAL{advent}-{pct}`) — PENDING CLIENT DECISION
- [ ] Privacy notice / terms texts mention the Switcher login and player profile — PENDING CLIENT DECISION
- [ ] Game database / leaderboard: required at launch or not — PENDING CLIENT DECISION
- [ ] Homepage visually approved by the client and frozen — PENDING CLIENT DECISION
- [ ] Real-device check (iPhone + Android) of all four games
- [ ] Full test suite, type check, production build green; frozen hashes OK
- [ ] `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` not set anywhere in production; no test tunnel running

Each following Advent Sunday (06.12., 13.12., 20.12.2026): the current game is selected by date
(`currentGame()` in `src/game/games.ts`); check the homepage marks the right game as «Aktuell».

## 9. Monitoring

Errors caught by the root error boundary are reported through Lovable's error reporting
(`src/lib/lovable-error-reporting.ts`). Server logs from the login contain only location and error code
(`[auth] …`), never tokens, emails or customer ids.
