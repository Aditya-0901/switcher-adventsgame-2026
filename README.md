# Switcher Adventsgame 2026

Four browser mini-games for Switcher's Advent season, one per Advent Sunday. Players sign in with their Switcher
(Shopify) customer account, play the current game, collect points and unlock Switcher vouchers. Built with
[Lovable](https://lovable.dev) (TanStack Start, React 19, TypeScript, Tailwind CSS v4).

> Status 20.11.2026: all four games are accepted by the client and frozen. Shopify login is implemented and partly
> tested against a real development store. Production hosting, the production Shopify store and the game database
> are **PENDING CLIENT DECISION** (see "Open items" below).

## The four games

| Advent | Date | Game | Route | Voucher thresholds (5 / 10 / 20 / 30 %) |
|---|---|---|---|---|
| 1 | 29.11.2026 | Tauchgang | `/spiel/tauchgang` | 130 / 200 / 280 / 420 points |
| 2 | 06.12.2026 | Farbenlager | `/spiel/farbenlager` | 550 / 900 / 1500 / 2600 points |
| 3 | 13.12.2026 | Geschenkturm | `/spiel/geschenkturm` | 440 / 750 / 1900 / 2550 points |
| 4 | 20.12.2026 | Bescherung | `/spiel/bescherung` | 300 / 500 / 650 / 850 points |

Source of truth: `src/game/games.ts` (`GAMES`, `TIERS`). Each game has its own rules/config file
`src/game/<spiel>.config.ts`, its route `src/routes/spiel.<spiel>.tsx` and its results screen
`src/components/game/<Spiel>Result.tsx` (route `/ergebnis/<spiel>`).

## Pages

| Route | What it is |
|---|---|
| `/` | Redirects to `/start` (HTTP 307). |
| `/start` | Homepage: sign-in, first-visit welcome form, four game cards with detail dialogs, leaderboard area (no data yet), vouchers. See `docs/homepage.md`. |
| `/spiel/<spiel>` | The game. Requires a Shopify login (checked on the server). |
| `/ergebnis/<spiel>` | Results screen. Requires a Shopify login. |
| `/auth/login`, `/auth/callback`, `/auth/logout`, `/auth/profile` | Server routes for the Shopify login and the player profile. See `docs/shopify-auth.md`. |

## How data is stored

- **Login and player profile:** Shopify Customer Account API (confidential OAuth client, PKCE). The session is an
  encrypted HttpOnly cookie. The player name and terms acceptance are stored on the Shopify customer in the metafield
  `custom.switcher_advent_profile`.
- **Scores, best scores, vouchers:** only in the player's browser (`localStorage`, keys `switcher-advent:*`, via
  `src/game/storage.ts`), separated per customer account (`src/lib/account/local-cache.ts`). There is **no game
  database yet** — cross-device scores and a live leaderboard are PENDING CLIENT DECISION.
- **Prototype password screen:** `src/components/PasswordGate.tsx` (client-side, not real security). Whether it stays
  at launch is PENDING CLIENT DECISION.

## Development

Requirements: Node.js and npm (the repository also contains `bun.lock`).

```sh
npm install
npm run dev        # dev server
npm test           # all tests (Vitest)
npm run build      # production build (output in .output/)
```

Type check, lint, local test mode without Shopify (`VITE_LOCAL_GAME_BYPASS=true`), environment variables, tunnel
tests and the frozen-hash check: see `docs/operations.md`. Never put real secret values into files or `VITE_*`
variables.

## Project rules (summary)

- **The four games are frozen.** Their files are listed with SHA-256 hashes in the freeze manifests (kept outside the
  repository, in the project's `_backups/FROZEN-ALL-FOUR-…` folder). Do not change them without explicit client
  approval; check the hashes after every change.
- Lovable manages database migrations, generated files and secrets (see `AGENTS.md`).
- Translation safety: Chrome page translation rewrites text nodes. Give dynamic text one string per element and give
  elements that swap in the same place their own `key` (`src/test/translation-safety.test.tsx`,
  `src/test/start-translation.test.tsx`).
- More rules for the games: `AGENTS.md` → "Project rules".

## Documentation

| Document | Content |
|---|---|
| `docs/shopify-auth.md` | Shopify login, player profile, security, configuration, real-store test status |
| `docs/homepage.md` | Homepage `/start`: structure, components, behaviour, accessibility |
| `docs/operations.md` | Commands, environment variables, secrets, hosting, rollback, tunnel tests, launch checklist |
| `docs/database-schema.md` | Game database — planning only, not implemented |
| `docs/leaderboard-logic.md` | Existing ranking and rank-point logic; proposed leaderboard rules (not implemented) |
| `AGENTS.md` | Rules for working on this project (Lovable + project rules) |

## Open items (PENDING CLIENT DECISION)

- Production hosting route (how the code reaches Lovable / production) and the final domain.
- Production Shopify store setup (Headless, confidential client, metafield definition, permissions).
- Password screen at launch: keep or remove.
- Voucher codes: currently fixed per game and tier (`WAL{advent}-{pct}`); unique codes would need a server/database.
- Game database (hosting, region, retention) and leaderboard rules.
- Privacy notice / terms texts; newsletter checkbox as preference only or as real marketing consent.
