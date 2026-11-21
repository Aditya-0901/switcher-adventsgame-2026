# Game database — schema plan

> **PLANNING ONLY. Nothing here is implemented.** There is no database, no Supabase connection, no Supabase package,
> no migration and no `supabase/` or `drizzle/` folder in this project (21.11.2026). Whether a database is needed for
> the launch is **PENDING CLIENT DECISION**. Schema changes must be made through Lovable (`AGENTS.md`), not by hand.
> This plan is written for this project only. It was reviewed against a reference schema from another project
> (Simmentaler, Supabase Auth) — patterns were adapted where useful (§15), nothing was copied.

Related: leaderboard rules and the full client decision checklist → [`leaderboard-logic.md`](leaderboard-logic.md)
(§C); login and profile → [`shopify-auth.md`](shopify-auth.md).

**Status legend** used below: **IMPLEMENTED** = in the code today · **DESIGNED** = specified here, not built ·
**PENDING CLIENT DECISION** = needs the client's answer · **FUTURE SUPABASE INTEGRATION** = built when the database
is connected (after approval).

## 1. Today and the goal

| Area | Today | With the database |
|---|---|---|
| Customer identity | **IMPLEMENTED**: Shopify login; encrypted session cookie; pseudonymous `accountTag` in the browser | unchanged; the server maps the customer to a `players` row (DESIGNED) |
| Player profile (name, terms) | **IMPLEMENTED**: Shopify customer metafield `custom.switcher_advent_profile` | unchanged — Shopify stays the source; the database keeps a copy of the display name |
| Scores, best scores | **IMPLEMENTED**: browser `localStorage` (`switcher-advent:*`), per device | accepted runs and best scores in the database, on every device (DESIGNED) |
| Vouchers | **IMPLEMENTED**: computed in the browser; fixed codes `WAL{advent}-{pct}` | awarded by the server from accepted runs (DESIGNED; code policy PENDING CLIENT DECISION) |
| Play windows | **IMPLEMENTED**: none — all four games are playable whenever the player is signed in | per-game windows enforced by the server (§6; PENDING CLIENT DECISION) |
| Leaderboard | **IMPLEMENTED**: none (homepage shows «Die Rangliste ist bald verfügbar») | computed on the server from best scores with `totalRankPoints` (DESIGNED) |

## 2. Decisions needed first — PENDING CLIENT DECISION

(All decisions, including the leaderboard rules, are collected as a checklist in
[`leaderboard-logic.md`](leaderboard-logic.md) §C, items C1–C16.)

| Topic | Options | Status |
|---|---|---|
| Hosting | Lovable Cloud (managed Supabase) or a separate Supabase project | PENDING CLIENT DECISION |
| Data region | Switzerland / EU | PENDING CLIENT DECISION |
| Retention | how long runs, scores and vouchers are kept after the campaign | PENDING CLIENT DECISION |
| Customer reference | pseudonymous reference only, or also the Shopify customer id (needed only if the server creates customer-specific discounts in Shopify) | PENDING CLIENT DECISION |
| Voucher policy | keep fixed codes or issue unique Shopify discount codes | PENDING CLIENT DECISION |
| Existing local scores | discard, or import as «unverified» (never into the leaderboard) | PENDING CLIENT DECISION |
| Play windows | when each game can be played and which runs count (§6) | PENDING CLIENT DECISION |
| Seasons | only Advent 2026, or prepared for later campaigns (§6) | PENDING CLIENT DECISION |

## 3. Access model (DESIGNED)

- **Server-only access.** The browser never talks to the database. All reads and writes go through the game's own
  server routes (like `/auth/*` today), which already know the customer from the encrypted session cookie.
- **Service-role key only in server-side secrets** (Lovable Secrets; name depends on the hosting choice — PENDING
  CLIENT DECISION). Never in a `VITE_` variable, never in browser code, never in the repository.
- **Row Level Security enabled on every table with no policies for the public roles** (`anon`, `authenticated`): the
  public API keys can read or write nothing. Only the server's service role has access.
- **Belt and braces:** additionally `revoke all` on every table and view from `anon` and `authenticated`, so a policy
  added by mistake later cannot open a path. Leaderboard views are read by the server only, never granted to public
  roles.
- **Database functions:** PostgreSQL grants `execute` on new functions to `PUBLIC` by default, and the API exposes
  functions as callable endpoints. Every function (especially `security definer` ones, e.g. block/unblock) gets
  `revoke all … from public`; only the server calls them.
- No Shopify customer id, email, name from Shopify or token is ever sent to the browser.

## 4. Shopify customer identity mapping (DESIGNED)

1. At login the server verifies the id_token; its `sub` identifies the customer within the store (**IMPLEMENTED**).
2. The server derives `customer_ref = HMAC-SHA256(PLAYER_REF_SECRET, shop_domain + ":" + sub)` — a pseudonymous,
   stable reference. `PLAYER_REF_SECRET` (proposed name) is a separate server secret: it must **not** be
   `SESSION_SECRET`, whose rotation would break the mapping.
3. `players` row created on the first score submission (or first login — PENDING CLIENT DECISION), unique per
   (`shop_domain`, `customer_ref`).
4. Whether the raw Shopify customer id is stored as well — PENDING CLIENT DECISION (§2). If stored: server-only
   column, never exposed.

There is no database-side user trigger (unlike Supabase Auth setups): identity comes from Shopify through the server.

## 5. Player profile

- Source of truth stays the Shopify metafield (name, terms version and time, newsletter preference) — **IMPLEMENTED**.
- `players.display_name` is a copy used for the leaderboard; refreshed from Shopify at each login (DESIGNED). Same
  rules as the welcome form (`normalizePlayerName` in `src/lib/auth/profile.ts`: 2–20 characters, NFC, no control
  characters). Validation stays in the server code; the database only checks the length (PostgreSQL's regex engine
  has no `\p{…}` Unicode classes, so the server rule cannot be mirrored exactly in a database check).
- Duplicate names are possible today (the welcome form does not check uniqueness). Enforcing case-insensitive unique
  names would need a check at saving time and a rule for existing duplicates — PENDING CLIENT DECISION (C4).
- Moderation status of the name (`name_status`) — rules PENDING CLIENT DECISION (§11).

## 6. Seasons and play windows (DESIGNED)

**Today (IMPLEMENTED):** no play window — every game is playable whenever the player is signed in; `currentGame()`
(`src/game/games.ts`) only decides which card is marked «Aktuell» (latest game whose date has started; it compares
the **UTC** date, so the badge switches at 01:00 Swiss time).

**Proposal:**
- `seasons` — one row per campaign (`advent-2026`). Runs, best scores, vouchers and leaderboards carry the season, so
  a later campaign never mixes with this one. Whether further seasons are planned — PENDING CLIENT DECISION.
- `game_windows` — per season and game: `opens_at`, `closes_at` (timestamps in Europe/Zurich time) and whether runs
  in that window count for the leaderboard / vouchers. Example options: each game from its Advent Sunday for one
  week; or from its Advent Sunday until the end of the campaign — PENDING CLIENT DECISION (C14).
- **Single source of truth:** the Advent dates live in `src/game/games.ts` (`iso`). The windows are derived from
  there (and seeded from there if a table is used); a test checks that table and code agree. No second, hand-kept
  schedule.
- The server checks the window when a run is **started and submitted**, using server time (never the device clock).

## 7. Proposed tables (DESIGNED)

All ids are `uuid` (generated). Timestamps are `timestamptz` (UTC). Game slugs are limited to the four games:
`tauchgang`, `farbenlager`, `geschenkturm`, `bescherung`. `updated_at` columns are maintained by a trigger.

### `seasons`
| Column | Type | Constraint / note |
|---|---|---|
| `slug` | text | **PK**, e.g. `advent-2026` |
| `name` | text | not null |
| `starts_on`, `ends_on` | date | not null; check `ends_on >= starts_on` |

### `game_windows`
| Column | Type | Constraint / note |
|---|---|---|
| `season` | text | **FK** → `seasons(slug)` |
| `game_slug` | text | check in the four slugs |
| `opens_at`, `closes_at` | timestamptz | not null; check `closes_at > opens_at` |
| `counts_for_ranking` | boolean | not null — PENDING CLIENT DECISION |
| | | **PK (`season`, `game_slug`)** |

### `players`
| Column | Type | Constraint / note |
|---|---|---|
| `id` | uuid | **PK** |
| `shop_domain` | text | not null |
| `customer_ref` | text | not null — pseudonymous HMAC (§4) |
| `display_name` | text | not null, length 2–20 (copy from Shopify) |
| `name_status` | text | not null, check in (`visible`, `hidden`, `pending_review`); default PENDING CLIENT DECISION |
| `leaderboard_visible` | boolean | not null; default depends on opt-in/opt-out — PENDING CLIENT DECISION |
| `created_at`, `updated_at` | timestamptz | not null |
| | | **unique (`shop_domain`, `customer_ref`)** |

### `game_runs` — one row per started game; carries the one-time run token and the submission
| Column | Type | Constraint / note |
|---|---|---|
| `id` | uuid | **PK** |
| `player_id` | uuid | not null, **FK** → `players(id)` on delete cascade |
| `season` | text | not null, **FK** → `seasons(slug)` |
| `game_slug` | text | not null, check in the four slugs |
| `run_token_hash` | text | not null, **unique** — SHA-256 of the one-time token; the token itself is never stored |
| `status` | text | not null, check in (`issued`, `submitted`, `rejected`, `expired`) — the submission outcome |
| `is_valid` | boolean | not null, default true — admin/moderation switch; only valid submitted runs count |
| `invalid_reason` | text | null, or check in (`blocked`, `manual`, `implausible_review`) — lets «unblock» restore only what blocking took away |
| `issued_at` | timestamptz | not null |
| `expires_at` | timestamptz | not null — token lifetime PENDING CLIENT DECISION |
| `submitted_at` | timestamptz | null until submitted |
| `score` | integer | null until submitted; check `score between 0 and 1000000` (sanity bound only — the real per-game limits are checked by the server, leaderboard-logic B3) |
| `duration_ms` | integer | measured on the server between issue and submission; check ≥ 0 |
| `rules_version` | text | not null — version of `TIERS` / `RANK_CAP` in `src/game/games.ts` used for this run (thresholds changed once already, 15./16.11.2026) |
| `reject_reason` | text | set when `status = 'rejected'` (e.g. `expired`, `outside_window`, `implausible`, `rate_limited`, `blocked`) |

Indexes: (`player_id`, `season`, `game_slug`); (`season`, `game_slug`, `score` desc) where `status = 'submitted'
and is_valid`; (`status`, `expires_at`) for clean-up.

### `player_best_scores` — best valid score per player, season and game
| Column | Type | Constraint / note |
|---|---|---|
| `player_id` | uuid | **FK** → `players(id)` on delete cascade |
| `season` | text | **FK** → `seasons(slug)` |
| `game_slug` | text | check in the four slugs |
| `best_score` | integer | not null, ≥ 0 |
| `best_run_id` | uuid | **FK** → `game_runs(id)` on delete set null (old runs may be pruned, §13) |
| `achieved_at` | timestamptz | not null — when the best score was first reached (needed for a time-based tie-break, if chosen) |
| `updated_at` | timestamptz | not null |
| | | **PK (`player_id`, `season`, `game_slug`)** |

This table is a **derived cache** of valid submitted runs. Whenever runs are invalidated (blocking, manual review) or
restored, the affected rows are recomputed from `game_runs` in the same transaction. (Alternative: a view over
`game_runs` — always correct, slower; choice at implementation time.) Rank points are computed from these values with
the existing formula ([`leaderboard-logic.md`](leaderboard-logic.md) §A2), not stored.

### `vouchers`
| Column | Type | Constraint / note |
|---|---|---|
| `id` | uuid | **PK** |
| `player_id` | uuid | **FK** → `players(id)` on delete cascade |
| `season` | text | **FK** → `seasons(slug)` |
| `game_slug` | text | check in the four slugs |
| `pct` | integer | check in (5, 10, 20, 30) |
| `run_id` | uuid | **FK** → `game_runs(id)` on delete set null — the accepted run that reached the threshold |
| `code` | text | fixed or unique code — PENDING CLIENT DECISION |
| `shopify_discount_ref` | text | only if unique Shopify codes are used — PENDING CLIENT DECISION |
| `issued_at` | timestamptz | not null |
| `revealed_at` | timestamptz | null until shown to the player |
| | | **unique (`player_id`, `season`, `game_slug`, `pct`)** — one voucher per game and percentage |

Thresholds come from `TIERS` in `src/game/games.ts` (single source of truth; not duplicated in the database).

### `blocked_players` — moderation
| Column | Type | Constraint / note |
|---|---|---|
| `player_id` | uuid | **PK**, **FK** → `players(id)` on delete cascade |
| `reason` | text | not null |
| `blocked_at` | timestamptz | not null |
| `blocked_by` | text | staff identifier (no customer data) |

A separate table (not a flag on `players`), never readable by public roles. Effects in §11. Who may block, appeals,
and whether vouchers are revoked — PENDING CLIENT DECISION.

### Optional: `leaderboard_snapshots`
Only if movement arrows (up/down) should compare fixed points in time: `snapshot_at`, `season`, `scope` (overall or
game slug), `player_id` (**FK**), `position`, `points`; **PK (`snapshot_at`, `season`, `scope`, `player_id`)**.
PENDING CLIENT DECISION.

### Keys, constraints and indexes (summary)

| Table | Primary key | Foreign keys (on delete) | Unique | Extra indexes |
|---|---|---|---|---|
| `seasons` | `slug` | — | — | — |
| `game_windows` | (`season`, `game_slug`) | `season` → `seasons` | — | — |
| `players` | `id` | — | (`shop_domain`, `customer_ref`) | — |
| `game_runs` | `id` | `player_id` → `players` (cascade); `season` → `seasons` | `run_token_hash` | (`player_id`, `season`, `game_slug`); (`season`, `game_slug`, `score` desc) where submitted and valid; (`status`, `expires_at`) |
| `player_best_scores` | (`player_id`, `season`, `game_slug`) | `player_id` → `players` (cascade); `best_run_id` → `game_runs` (set null) | — | (`season`, `game_slug`, `best_score` desc) |
| `vouchers` | `id` | `player_id` → `players` (cascade); `run_id` → `game_runs` (set null) | (`player_id`, `season`, `game_slug`, `pct`) | — |
| `blocked_players` | `player_id` | `player_id` → `players` (cascade) | — | — |
| `leaderboard_snapshots` (optional) | (`snapshot_at`, `season`, `scope`, `player_id`) | `player_id` → `players` (cascade) | — | — |

Check constraints: game slug in the four games; `pct` in (5, 10, 20, 30); `score` between 0 and 1000000;
`best_score`, `duration_ms` ≥ 0; window and season dates ordered; `status`, `name_status`, `invalid_reason` in their
listed values. Row Level Security on every table, grants revoked (§3).

## 8. Diagram

```mermaid
erDiagram
    SEASONS ||--o{ GAME_WINDOWS : defines
    SEASONS ||--o{ GAME_RUNS : "season"
    PLAYERS ||--o{ GAME_RUNS : starts
    PLAYERS ||--o{ PLAYER_BEST_SCORES : "best per season and game"
    PLAYERS ||--o{ VOUCHERS : earns
    PLAYERS ||--o| BLOCKED_PLAYERS : "may be blocked"
    PLAYERS ||--o{ LEADERBOARD_SNAPSHOTS : "optional"
    GAME_RUNS ||--o| PLAYER_BEST_SCORES : "best_run_id"
    GAME_RUNS ||--o{ VOUCHERS : "run_id"

    SEASONS {
        text slug PK
        date starts_on
        date ends_on
    }
    GAME_WINDOWS {
        text season PK
        text game_slug PK
        timestamptz opens_at
        timestamptz closes_at
        boolean counts_for_ranking
    }
    PLAYERS {
        uuid id PK
        text shop_domain
        text customer_ref "HMAC, unique with shop_domain"
        text display_name
        text name_status
        boolean leaderboard_visible
    }
    GAME_RUNS {
        uuid id PK
        uuid player_id FK
        text season FK
        text game_slug
        text run_token_hash UK
        text status
        boolean is_valid
        text invalid_reason
        int score
        int duration_ms
        text rules_version
    }
    PLAYER_BEST_SCORES {
        uuid player_id PK
        text season PK
        text game_slug PK
        int best_score
        uuid best_run_id FK
        timestamptz achieved_at
    }
    VOUCHERS {
        uuid id PK
        uuid player_id FK
        text season
        text game_slug
        int pct
        uuid run_id FK
        text code
    }
    BLOCKED_PLAYERS {
        uuid player_id PK
        text reason
        text blocked_by
    }
    LEADERBOARD_SNAPSHOTS {
        timestamptz snapshot_at PK
        text season PK
        text scope PK
        uuid player_id PK
        int position
        int points
    }
```

Deleting a player cascades to all of their rows.

## 9. Score submission and validation (DESIGNED)

1. **Start:** `POST` start-run (server route, session required) → server checks the play window (§6) and that the
   player is not blocked → creates a `game_runs` row (`issued`, season, `rules_version`) and returns a random one-time
   token; only its hash is stored.
2. **Play:** the game runs in the browser as today (the frozen games are not changed; capture happens outside them).
3. **Submit:** `POST` submit-score with token + score → in **one transaction**: token exists, belongs to this player
   and game, `status = 'issued'`, not expired, window still open (or within a short grace period — PENDING CLIENT
   DECISION) → plausibility checks (leaderboard-logic §B3) → `submitted` or `rejected`. A second submission with the
   same token finds `status ≠ issued` and is refused (no double counting, safe retries).
4. **On acceptance:** update `player_best_scores` if higher; award vouchers for newly reached thresholds
   (`score >= threshold`; unique constraint prevents duplicates).
5. **Clean-up:** expired `issued` tokens → `expired` (interval PENDING CLIENT DECISION).

Scores are whole numbers as the games produce them; the database stores them unchanged (no multiplier, no rounding).

## 10. Ranking and rounding (DESIGNED — uses the IMPLEMENTED formulas)

- The leaderboard total is `totalRankPoints` over the player's best scores per game **within one season** — the
  existing formula (leaderboard-logic §A2). **Raw scores are never summed**: the four games have very different point
  scales (e.g. 420 vs 2600 for the 30 % threshold), so a raw sum would let one game dominate.
- Rank points are computed by the server with the existing TypeScript functions `rankPoints` / `totalRankPoints`
  (`Math.round`, cap 1200 per game) — not re-implemented in SQL. If a SQL version is ever needed, it must use
  `round()` on `numeric` (ties away from zero, like `Math.round` for these non-negative values), never on
  `double precision` (tie handling is platform-dependent, commonly «round half to even»), and a test must compare
  it with the TypeScript result.
- Changing the formula or thresholds during a campaign changes historical rank points; `rules_version` makes such a
  change visible — whether it is allowed is PENDING CLIENT DECISION (C16).
- Ordering and ties: the existing `rankLeaderboard` (competition ranking, leaderboard-logic §A3).

## 11. Moderation (DESIGNED)

- Display names follow the welcome-form rules; offensive names can be hidden (`name_status = 'hidden'`) without
  blocking the player.
- **Blocking** a player (`blocked_players`) in one transaction: marks all their runs `is_valid = false`,
  `invalid_reason = 'blocked'`; recomputes their best scores (they drop out of every leaderboard); new runs are
  refused at start. **Unblocking** removes the row and restores only runs with `invalid_reason = 'blocked'` — runs
  invalidated for another reason stay invalid.
- Single runs can be invalidated manually (`invalid_reason = 'manual'`) instead of being deleted, so the decision is
  traceable and reversible.
- Word list, review process, who moderates and whether vouchers are revoked — PENDING CLIENT DECISION.

## 12. Cross-device synchronisation (FUTURE SUPABASE INTEGRATION)

- After login the homepage and results pages read best scores, vouchers and the leaderboard from the server, so a
  player sees the same data on every device.
- `localStorage` then only caches the server data (the per-customer isolation stays as is — IMPLEMENTED).
- Scores played before the database exists are local and unverified; whether they are discarded or imported as
  «unverified» (never ranked) — PENDING CLIENT DECISION.

## 13. Privacy, retention and deletion — PENDING CLIENT DECISION

- Data minimisation: no email, no real name, no address, no IP address, no date of birth stored; only the
  pseudonymous reference, the chosen player name, runs, best scores and vouchers.
- Retention period after the campaign (last game 20.12.2026): PENDING CLIENT DECISION. Expired run tokens are deleted
  regularly; pruning old runs keeps best scores and vouchers (`on delete set null`).
- Deletion on request or when the Shopify customer is deleted: delete the `players` row — everything cascades. How
  such requests reach the game (manual or automated) — PENDING CLIENT DECISION.
- Backups and their retention depend on the hosting choice — PENDING CLIENT DECISION.
- The privacy notice must describe the leaderboard, the shown name and the stored data — text PENDING CLIENT DECISION.

## 14. Migration and deployment considerations (FUTURE SUPABASE INTEGRATION)

- Schema changes only through Lovable (migrations are managed there, `AGENTS.md`); separate databases for
  development / preview and production. **No test or development rows in the production database** (no «test days»
  or test players).
- Secrets (service key, `PLAYER_REF_SECRET`) only in Lovable Secrets, per environment.
- **Rollout order:** schema with RLS and revoked grants → server routes (start / submit) deployed and tested with one
  real submission → homepage switches from `NO_LEADERBOARD` to server data → test with the development store →
  production. Security-tightening migrations run only after the server path they rely on is live.
- **Never delete runs to retire or rename something**: games are fixed to the four slugs; a game can be closed by its
  window, not by deleting data.
- Rollback: switch back to `NO_LEADERBOARD`; the games keep working because they never depended on the database.
- The four frozen games and `src/game/storage.ts` stay unchanged.

## 15. Reference review — Simmentaler schema (21.11.2026)

All 27 migrations and `schema_komplett.sql` (identical content) of the other project were read; no SQL was executed
and nothing was copied. Its identity model (Supabase Auth `auth.users`, profiles with email and date of birth, admin
flag, client-side inserts via RLS) does not fit Switcher's Shopify login and server-only access.

| Pattern in the reference | Switcher treatment |
|---|---|
| Seasons table + season on game days; leaderboards per season | **Adopted** as `seasons` + `season` on runs, best scores, vouchers (§6, §7) |
| Play window per game (`match_date` … `ends_on`), schedule kept twice (code + DB, «keep in sync») | **Adopted as windows**, but derived from `src/game/games.ts` only, with a sync test (§6); window values PENDING CLIENT DECISION |
| Client inserts via RLS, later closed: service-role only, `revoke insert`, sanity check on score | **Adopted**: server-only from the start, grants revoked, sanity bound 0…1 000 000 (§3, §7) |
| HMAC start token bound to user + session + day; idempotent `client_session_id` | **Adopted** as single-use run tokens (§9) |
| Multiplier snapshot per play | **Adapted** as `rules_version` per run (Switcher has no multipliers) |
| `floor()` → `round()` change rewrote historical scores | **Lesson**: rounding only in the TypeScript formulas; numeric-round rule if SQL is ever used (§10) |
| `blocked_players` table, trigger invalidating new plays, block/unblock invalidating past plays; unblock restored all | **Adopted** with `invalid_reason` so unblock restores only block-related runs; best-score cache recomputed (§7, §11) |
| `security definer` functions executable by `PUBLIC` by default | **Adopted** as a rule: revoke from `public` (§3) |
| Leaderboard total = SUM of raw daily-best scores (their own open question about different point scales) | **Not adopted**: Switcher keeps `totalRankPoints` (§10) |
| Ties ranked by earliest `last_played_at` | **Not adopted as default** (Switcher's implemented competition ranking stays); `achieved_at` stored in case the client chooses a time-based tie-break for prizes (C7) |
| Unique case-insensitive display names | **Client decision** (C4) — not enforced today |
| Retiring games by deleting their plays; test days in the production DB | **Not adopted** (§14) |
| Multipliers / tournament phases, i18n columns, country, date of birth, admin flag on profiles | **Not needed** for Switcher |

## 16. What would change in the application (FUTURE SUPABASE INTEGRATION, after approval)

New server routes (start run, submit score, read leaderboard / own data); the homepage and results pages read from
them. The existing ranking code (`src/lib/leaderboard.ts`), rank-point formulas (`src/game/games.ts`) and leaderboard
UI states are reused. Nothing of this is built.
