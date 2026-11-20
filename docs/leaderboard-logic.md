# Leaderboard logic

Status 20.11.2026. **Part A describes what exists in the code today. Part B is a proposal only — nothing in it is
implemented.** There is no live leaderboard: no data source exists (see `docs/database-schema.md`). Every rule not
decided by the client is marked **PENDING CLIENT DECISION**.

# Part A — existing behaviour (from the source code)

## A1. Voucher thresholds (source: `TIERS` in `src/game/games.ts`)

| Game | 5 % | 10 % | 20 % | 30 % |
|---|---|---|---|---|
| Tauchgang | 130 | 200 | 280 | 420 |
| Farbenlager | 550 | 900 | 1500 | 2600 |
| Geschenkturm | 440 | 750 | 1900 | 2550 |
| Bescherung | 300 | 500 | 650 | 850 |

A threshold is reached when the score is **greater than or equal to** the value (`reachedTiers`). Voucher codes are
fixed per game and percentage: `WAL{advent}-{pct}` (`voucherCode`), e.g. Advent 1, 30 % → `WAL1-30`.

## A2. Rank points (source: `rankPoints`, `totalRankPoints`, `RANK_CAP` in `src/game/games.ts`)

Each game's score is converted to rank points so that the four games are comparable:

```
rank points (one game) = min(1200, round(max(0, score) / threshold_30% × 1000))
total rank points      = sum of the rank points of the player's best score in each game
```

- Reaching the game's 30 % threshold = **1000** rank points; linear below; capped at **1200** (`RANK_CAP`).
- Maximum total: 4 × 1200 = **4800**.

| Game | 30 % threshold (= 1000 points) | Lowest score that reaches the cap (1200, after rounding) |
|---|---|---|
| Tauchgang | 420 | 504 |
| Farbenlager | 2600 | 3119 |
| Geschenkturm | 2550 | 3059 |
| Bescherung | 850 | 1020 |

Today the total is computed in the browser from the player's **local** best scores and shown to the signed-in player
as «Deine Ranglistenpunkte» (`src/routes/start.tsx` → `Leaderboard`). It is not compared with anyone.

## A3. Ranking and ties (source: `src/lib/leaderboard.ts`)

`rankLeaderboard(entries)`:
1. Points are cleaned: non-numbers become 0, decimals are rounded down, negatives become 0.
2. Sorted by points (highest first), then by name (Swiss-German collation, case- and accent-insensitive), then by id —
   so the order is stable.
3. **Competition ranking:** equal points share a place, the next place skips (1, 2, 2, 4). Each entry has
   `position` and `tied` (true if it shares the place).

`withMovement(previous, current)` / `movementBetween`: compares each entry's position (matched by `id`) with an earlier
ranking: `up` by n places, `down` by n, `same`, or `new` (not in the earlier ranking, or no earlier ranking given).

Input entries have an opaque `id` (never a Shopify customer id), a `name`, `points` and an optional `isMe` flag.
Tests: `src/test/leaderboard.test.tsx`.

## A4. What the homepage shows today (source: `src/components/home/Leaderboard.tsx`)

Title «Gesamtrangliste», subtitle «Ranglistenpunkte aus allen vier Spielen». The data state is always
`NO_LEADERBOARD` (`status: "unavailable"`) → «Die Rangliste ist bald verfügbar». Prepared but unused states:
`loading` («Rangliste wird geladen»), `error` («Die Rangliste konnte nicht geladen werden. …»), `ready` with
entries, and «Noch keine Einträge» for an empty list. No sample or invented players are ever shown.

# Part B — proposal (not implemented)

## B1. Data source

Server-side only, from the proposed tables in `docs/database-schema.md` (`player_best_scores` → total rank points
with the formula in A2, then `rankLeaderboard`). The browser receives only display names, points, positions and
an opaque id per entry, plus the player's own position. Requires the database — PENDING CLIENT DECISION.

## B2. Score validation and anti-cheat

The games run in the browser, so a determined player can always fake a score. The aim is to make cheating hard and
detectable, not impossible. Fully verifying gameplay (e.g. replaying inputs on the server) would require changes to
the frozen games and is **not** proposed.

| Measure | Proposal | Values |
|---|---|---|
| Login required | scores accepted only with a valid session (already required to play) | — |
| One-time run token | server issues a token at game start, bound to player and game; a score is accepted once per token | token lifetime PENDING CLIENT DECISION |
| Plausibility: score range | reject scores above a per-game maximum | maximum per game PENDING CLIENT DECISION |
| Plausibility: duration | server measures time between token issue and submit; reject runs too short for the score | thresholds PENDING CLIENT DECISION |
| Rate limit | limit runs per player per hour | limit PENDING CLIENT DECISION |
| Blocklist | `blocked_players`: runs rejected, player hidden from the leaderboard | process PENDING CLIENT DECISION |
| Review | flagged runs (just under a limit, many top scores in a row) listed for manual review | who reviews: PENDING CLIENT DECISION |

Vouchers would be issued by the server from accepted runs only (thresholds from A1).

## B3. Display names

- Shown name = the player name from the Shopify profile (2–20 characters, same rules as the welcome form); never the
  email or real name from Shopify.
- Duplicate names allowed (entries are told apart by the opaque id).
- Moderation of offensive names (word list and/or manual removal) — PENDING CLIENT DECISION.
- Changing the name later — not possible today (no edit screen); whether to offer it — PENDING CLIENT DECISION.

## B4. Scope, time windows and ties

| Question | Proposal / status |
|---|---|
| Scope | Overall leaderboard over all four games (matches today's UI «Gesamtrangliste»). Per-game leaderboards in addition — PENDING CLIENT DECISION |
| Time window | Whole campaign 29.11.–20.12.2026, or per Advent week — PENDING CLIENT DECISION |
| End of the leaderboard / final standings date | PENDING CLIENT DECISION |
| Prizes for top places | PENDING CLIENT DECISION; if yes, a fair tie-break is needed (e.g. who reached the points first) — PENDING CLIENT DECISION. Today's name order within a tie is for display only |
| Length | top N plus the player's own position — N PENDING CLIENT DECISION |
| Movement arrows | needs stored snapshots (optional table in the schema plan); reference point (daily, weekly) — PENDING CLIENT DECISION |
| Refresh | computed on the server with a short cache (e.g. 1 minute) — value PENDING CLIENT DECISION |

## B5. Opt-out and privacy

- Whether players appear by default (opt-out) or only after agreeing (opt-in) — PENDING CLIENT DECISION.
- A player who opts out keeps playing and collecting vouchers; only their leaderboard entry is hidden.
- The privacy notice must mention the leaderboard and the shown name — text PENDING CLIENT DECISION.

## B6. Order of work (after approval)

1. Client decisions (database hosting/region/retention, rules above).
2. Schema via Lovable; server routes for run start, score submit, leaderboard read.
3. Homepage switches from `NO_LEADERBOARD` to the server data; the existing ranking code and UI states are reused.
4. Tests for validation limits, ties, opt-out and the blocklist; real-store test.
