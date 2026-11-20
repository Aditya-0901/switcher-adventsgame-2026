# Game database — schema plan

> **PLANNING ONLY. Nothing here is implemented.** There is no database, no Supabase connection, no migration and no
> `supabase/` or `drizzle/` folder in the project (20.11.2026). Whether a database is needed for the launch is
> **PENDING CLIENT DECISION**. Schema changes must be made through Lovable (`AGENTS.md`), not by hand.

## 1. Why a database

Today scores, best scores and vouchers live only in the player's browser (`src/game/storage.ts`, keys
`switcher-advent:*`), separated per customer account. Consequences: no cross-device scores, data is deleted on logout
or when another customer signs in on the device, no live leaderboard, vouchers cannot be validated server-side.
The player profile (name, terms acceptance) already lives in Shopify (`custom.switcher_advent_profile`) and does
**not** need the database.

## 2. Decisions needed first — PENDING CLIENT DECISION

| Topic | Options | Status |
|---|---|---|
| Hosting | Lovable Cloud (managed Supabase) or a separate Supabase project | PENDING CLIENT DECISION |
| Data region | Switzerland / EU | PENDING CLIENT DECISION |
| Retention | how long runs, scores and vouchers are kept after the campaign | PENDING CLIENT DECISION |
| Voucher policy | keep fixed codes `WAL{advent}-{pct}` or issue unique Shopify discount codes | PENDING CLIENT DECISION |
| Leaderboard | required or not; rules in `docs/leaderboard-logic.md` | PENDING CLIENT DECISION |
| Customer reference | store a pseudonymous reference only, or the Shopify customer id (needed if the server must create customer-specific discounts in Shopify) | PENDING CLIENT DECISION |

Note: a schema supplied on 18.11.2026 belongs to a different client and game; it may serve only as a pattern
(server-only inserts, one-time run tokens, blocklist). Its identity model (Supabase Auth users) does not fit the
Shopify login and must not be used.

## 3. Access model (proposal)

- **Server-only access.** The browser never talks to the database. All reads and writes go through the game's own
  server routes (like `/auth/*` today), which already know the customer from the encrypted session cookie.
- The server uses a service key stored only in Lovable Secrets (name depends on the hosting choice — PENDING CLIENT
  DECISION); never a `VITE_` variable, never in browser code.
- **Row Level Security enabled on every table with no policies for the public roles** (`anon`, `authenticated`), so the
  public API keys can read or write nothing. Only the server's service role has access.
- No Shopify customer id, email or token is ever sent to the browser (same rule as the login).

## 4. Proposed tables

All ids are `uuid` (generated). Timestamps are `timestamptz` in UTC. Game slugs are limited to the four games:
`tauchgang`, `farbenlager`, `geschenkturm`, `bescherung`.

### `players`
| Column | Type | Constraint / note |
|---|---|---|
| `id` | uuid | primary key |
| `shop_domain` | text | not null — the store the customer belongs to |
| `customer_ref` | text | not null — pseudonymous reference derived on the server from the Shopify customer (e.g. HMAC); see §2 |
| `display_name` | text | not null; 2–20 characters, same rules as the welcome form (`normalizePlayerName` in `src/lib/auth/profile.ts`); copied from the Shopify profile |
| `leaderboard_visible` | boolean | default per leaderboard opt-in/opt-out rule — PENDING CLIENT DECISION |
| `created_at`, `updated_at` | timestamptz | not null |
| | | **unique (`shop_domain`, `customer_ref`)** |

### `game_runs` — one row per started game
| Column | Type | Constraint / note |
|---|---|---|
| `id` | uuid | primary key |
| `player_id` | uuid | not null, references `players(id)` on delete cascade |
| `game_slug` | text | not null, check in the four slugs |
| `run_token_hash` | text | not null, **unique** — hash of a one-time token the server issues at game start |
| `status` | text | not null, check in (`issued`, `submitted`, `rejected`, `expired`) |
| `issued_at` | timestamptz | not null |
| `submitted_at` | timestamptz | null until submitted |
| `score` | integer | null until submitted; check `score >= 0` and ≤ a per-game plausibility maximum (values PENDING, see leaderboard doc) |
| `duration_ms` | integer | measured on the server between issue and submit |
| `reject_reason` | text | set when `status = rejected` |

Indexes: (`player_id`, `game_slug`), (`game_slug`, `score` desc) where `status = 'submitted'`, (`status`, `issued_at`)
for expiring old tokens.

### `player_best_scores` — best accepted score per player and game
| Column | Type | Constraint / note |
|---|---|---|
| `player_id` | uuid | references `players(id)` on delete cascade |
| `game_slug` | text | check in the four slugs |
| `best_score` | integer | not null, ≥ 0 |
| `best_run_id` | uuid | references `game_runs(id)` |
| `updated_at` | timestamptz | not null |
| | | **primary key (`player_id`, `game_slug`)** |

Updated by the server in the same transaction that accepts a run. Rank points are computed from these values with
the existing formula (`docs/leaderboard-logic.md`), not stored separately.

### `vouchers`
| Column | Type | Constraint / note |
|---|---|---|
| `id` | uuid | primary key |
| `player_id` | uuid | references `players(id)` on delete cascade |
| `game_slug` | text | check in the four slugs |
| `pct` | integer | check in (5, 10, 20, 30) |
| `run_id` | uuid | references `game_runs(id)` — the run that reached the threshold |
| `code` | text | fixed code or unique code — PENDING CLIENT DECISION |
| `shopify_discount_ref` | text | null unless unique Shopify codes are used — PENDING CLIENT DECISION |
| `issued_at` | timestamptz | not null |
| `revealed_at` | timestamptz | null until shown to the player |
| | | **unique (`player_id`, `game_slug`, `pct`)** |

Thresholds come from `TIERS` in `src/game/games.ts` (single source of truth; not duplicated in the database).

### `blocked_players`
| Column | Type | Constraint / note |
|---|---|---|
| `player_id` | uuid | primary key, references `players(id)` on delete cascade |
| `reason` | text | not null |
| `blocked_at` | timestamptz | not null |
| `blocked_by` | text | who blocked (staff identifier, no customer data) |

A blocked player's runs are rejected and the player is hidden from the leaderboard. Who may block and the appeal
process — PENDING CLIENT DECISION.

### Optional: `leaderboard_snapshots`
Only if the leaderboard should show movement (up/down) between fixed points in time: `snapshot_at`, `player_id`,
`position`, `points`; primary key (`snapshot_at`, `player_id`). PENDING CLIENT DECISION (see leaderboard doc).

## 5. Relationships

```
players 1 ── n game_runs
players 1 ── n player_best_scores (one per game)
players 1 ── n vouchers (at most one per game and percentage)
players 1 ── 0..1 blocked_players
game_runs 1 ── 0..1 player_best_scores.best_run_id, vouchers.run_id
```

Deleting a player cascades to all of their rows.

## 6. Data retention and deletion — PENDING CLIENT DECISION

- Retention period for runs, best scores and vouchers after the campaign (last game 20.12.2026): PENDING CLIENT
  DECISION.
- Expired, never-submitted run tokens: delete regularly (proposal: after 24 hours; value PENDING).
- Deletion on request (data-protection request or deleted Shopify customer): delete the `players` row — everything
  else cascades. How such requests reach the game (manual process or an automated Shopify signal) — PENDING CLIENT
  DECISION.
- Backups and their retention depend on the hosting choice — PENDING CLIENT DECISION.
- The privacy notice must describe this data (player name, scores, vouchers) — text PENDING CLIENT DECISION.

## 7. What would change in the application (later, after approval)

New server routes for starting a run (issue token) and submitting a score; the homepage and results pages would read
best scores, vouchers and the leaderboard from those routes. The four frozen games and `src/game/storage.ts` would not
change (scores would be captured outside the frozen files, as proposed on 18.11.2026). Nothing of this is built.
