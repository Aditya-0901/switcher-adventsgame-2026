# Leaderboard logic

Status 21.11.2026. **Part A describes what exists in the code today. Part B is a proposal only — nothing in it is
implemented.** Part C lists the decisions the client has to make. There is no live leaderboard: no data source exists
and Supabase is not connected (see [`database-schema.md`](database-schema.md)). Every rule not decided by the client is
marked **PENDING CLIENT DECISION**.

# A. Existing implemented logic

## A1. Voucher thresholds (source: `TIERS` in `src/game/games.ts`)

| Game | 5 % | 10 % | 20 % | 30 % |
|---|---|---|---|---|
| Tauchgang | 130 | 200 | 280 | 420 |
| Farbenlager | 550 | 900 | 1500 | 2600 |
| Geschenkturm | 440 | 750 | 1900 | 2550 |
| Bescherung | 300 | 500 | 650 | 850 |

A threshold is reached when the score is **greater than or equal to** the value (`reachedTiers`: `score >= t.at`).
Voucher codes are fixed per game and percentage: `WAL{advent}-{pct}` (`voucherCode`), e.g. Advent 1, 30 % →
`WAL1-30`. Vouchers are computed and stored in the browser today.

## A2. Rank points — 30 % normalisation and cap (source: `src/game/games.ts`)

```ts
export const RANK_CAP = 1200;
export function rankPoints(slug: GameSlug, score: number) {
  const top = TIERS[slug].find((t) => t.pct === 30)!.at;
  return Math.min(RANK_CAP, Math.round((Math.max(0, score) / top) * 1000));
}
export const totalRankPoints = (bests: Partial<Record<GameSlug, number>>) =>
  (Object.entries(bests) as [GameSlug, number][]).reduce((a, [slug, v]) => a + rankPoints(slug, v ?? 0), 0);
```

- Each game's score is normalised to its **30 % voucher threshold**: reaching it = **1000** rank points; linear
  below; negative scores count as 0; the result is rounded (`Math.round`) and capped at **1200** (`RANK_CAP`).
- `totalRankPoints` adds the rank points of the player's best score in each played game; maximum 4 × 1200 = **4800**.

| Game | 30 % threshold (= 1000 points) | Lowest score that reaches the cap (1200, after rounding) |
|---|---|---|
| Tauchgang | 420 | 504 |
| Farbenlager | 2600 | 3119 |
| Geschenkturm | 2550 | 3059 |
| Bescherung | 850 | 1020 |

Today the total is computed in the browser from the player's **local** best scores and shown to the signed-in player
as «Deine Ranglistenpunkte». It is not compared with anyone.

## A3. Ranking, ties and position changes (source: `src/lib/leaderboard.ts`)

`rankLeaderboard(entries)`:
1. Points are cleaned: non-numbers become 0, decimals are rounded down (`Math.floor`), negatives become 0.
2. Sorted by points (highest first), then by name (`Intl.Collator("de-CH", { sensitivity: "base" })` — case- and
   accent-insensitive), then by id — so the order is stable.
3. **Competition ranking:** equal points share a place and the next place skips (1, 2, 2, 4). Each entry gets
   `position` and `tied`.

`withMovement(previous, current)` / `movementBetween`: compares each entry's position (matched by its opaque `id`)
with an earlier ranking → `up` by n places, `down` by n, `same`, or `new` (not in the earlier ranking, or no earlier
ranking given).

Entries carry an opaque `id` (never a Shopify customer id), a `name`, `points` and an optional `isMe` flag.
Tests: `src/test/leaderboard.test.tsx` (unchanged behaviour).

**Play windows today:** none — all four games are playable whenever the player is signed in. `currentGame()` only
marks the «Aktuell» card (latest game whose date has started, compared by UTC date).

## A4. Homepage display (source: `src/components/home/Leaderboard.tsx`, 21.11.2026)

- Title «Gesamtrangliste», subtitle «Ranglistenpunkte aus allen vier Spielen»; dark green header with gold accents.
- The data state on the homepage is always `NO_LEADERBOARD` (`status: "unavailable"`) →
  «Die Rangliste ist bald verfügbar» with a decorative podium and the note that the leaderboard starts once points
  are stored centrally. **No sample or invented players are shown.**
- Prepared states (used once a data source exists): `loading` («Rangliste wird geladen», skeleton), `error`
  («Gerade nicht erreichbar»), `ready` with «Noch keine Einträge» for an empty list.
- `ready` display: places 1–3 as a podium (gold, silver, bronze by **place**, so a tie for 1st shows two gold medals;
  visually 2 – 1 – 3 on desktop, read in order 1, 2, 3 by screen readers), then rows with place («=2» for ties), name,
  points and movement. At most **10** entries (`VISIBLE_ROWS`) plus the player's own entry below if it is further
  down — the number 10 is a display proposal, PENDING CLIENT DECISION (C3).
- **Development preview only:** on the local dev server, `?rangliste=vorschau` shows clearly labelled sample data
  («Vorschau · Beispieldaten», names «Beispiel A …»; `src/lib/leaderboard-preview.ts`). It is inactive in production
  builds, on non-local hosts and through the tunnel, and never mixes in real player data.
- Accessibility and motion: one ordered list labelled «Rangliste»; places, ties and movement have screen-reader
  labels; points read as «… Punkte»; rows fade in briefly, nothing moves with `prefers-reduced-motion`.
- Tests: `src/test/leaderboard-ui.test.tsx`.

# B. Proposed future backend logic (not implemented)

## B1. Server-authoritative score submission

Scores count only if the **server** accepted them: the browser reports a score for a run the server started
(`game_runs`, [`database-schema.md`](database-schema.md) §9). The server — not the browser — updates best scores,
computes rank points with the formula in A2 and ranks with the logic in A3. The browser receives only display names,
points, positions and opaque ids. Requires the database — PENDING CLIENT DECISION.

## B2. Single-use run tokens and duplicate prevention

- The server issues a random token at game start, bound to the player and the game; only its hash is stored.
- A score is accepted **once per token**: the token's status changes from `issued` to `submitted` in the same
  transaction that stores the score; a repeated or replayed submission is refused.
- Tokens expire (lifetime PENDING CLIENT DECISION); expired tokens cannot submit.

## B3. Plausibility validation

The games run in the browser, so a determined player can always fake a score; the aim is to make cheating hard and
detectable. Fully verifying gameplay (replaying inputs on the server) would require changes to the frozen games and is
**not** proposed.

| Check | Proposal | Values |
|---|---|---|
| Score range | reject scores above a per-game maximum | maximum per game PENDING CLIENT DECISION |
| Duration | reject runs too short for the reported score (server-measured time) | thresholds PENDING CLIENT DECISION |
| Session | only with a valid login session; token must belong to this player | — |
| Review | flag unusual patterns (many top scores in a row, values just under a limit) for manual review | who reviews: PENDING CLIENT DECISION |

## B4. Rate limiting

Limit started runs and submissions per player and time window; refuse with a clear message. Limits — PENDING CLIENT
DECISION.

## B5. Leaderboard scope, size and own rank

| Question | Proposal | Status |
|---|---|---|
| Overall leaderboard | sum of rank points over all four games (matches today's «Gesamtrangliste») | PENDING CLIENT DECISION |
| Per-game leaderboards | in addition, best score per game | PENDING CLIENT DECISION |
| Length | top 10 plus the player's own position | PENDING CLIENT DECISION |
| Ties | competition ranking as in A3; for prizes a tie-break is needed (e.g. who reached the points first) | PENDING CLIENT DECISION |

## B6. Display names and moderation

- Shown name = the player name from the Shopify profile (2–20 characters); never the email or the real name from
  Shopify. Duplicate names allowed (entries are told apart internally by the opaque id).
- Offensive names can be hidden without blocking the player; players can be blocked (`blocked_players`). Word list,
  review process, appeals and whether players can change their name — PENDING CLIENT DECISION.

## B7. Privacy and opt-out

- Opt-in or opt-out for appearing on the leaderboard — PENDING CLIENT DECISION. A player who is hidden keeps playing
  and collecting vouchers.
- The privacy notice must mention the leaderboard and the shown name — text PENDING CLIENT DECISION.

## B8. Refresh policy and time windows

| Question | Proposal | Status |
|---|---|---|
| Refresh | computed on the server with a short cache (e.g. 1 minute) | PENDING CLIENT DECISION |
| Time window | whole campaign 29.11.–20.12.2026, or per Advent week | PENDING CLIENT DECISION |
| Final standings | date and time when the leaderboard freezes | PENDING CLIENT DECISION |
| Movement arrows | compared with a stored snapshot (daily / weekly) | PENDING CLIENT DECISION |

## B9. Voucher award integrity

- Vouchers are awarded by the server only for **accepted** runs, using the thresholds in A1 (`score >= threshold`).
- At most one voucher per player, game and percentage (unique constraint).
- Fixed codes (today) cannot stop sharing; unique Shopify discount codes would — PENDING CLIENT DECISION.
- Whether vouchers of blocked players are revoked — PENDING CLIENT DECISION.

# C. Client decision checklist

All items: **PENDING CLIENT DECISION**.

- [ ] **C1 Overall vs per-game leaderboards** — overall only (today's UI), or overall + one per game.
- [ ] **C2 Ranking time window** — whole campaign 29.11.–20.12.2026, or per Advent week; date of final standings.
- [ ] **C3 Size and refresh** — top 10 + own rank (current display proposal) or another number; refresh interval.
- [ ] **C4 Display-name policy** — Shopify profile name as shown name; name changes allowed?
- [ ] **C5 Moderation and blocking** — word list, who reviews, appeals, consequences for vouchers.
- [ ] **C6 Privacy and opt-out** — opt-in or opt-out; privacy-notice text.
- [ ] **C7 Prizes** — are rankings tied to prizes? If yes: tie-break rule and stricter anti-cheat limits.
- [ ] **C8 Database hosting and region** — Lovable Cloud or own Supabase project; Switzerland / EU.
- [ ] **C9 Data retention and deletion** — retention period after 20.12.2026; deletion process.
- [ ] **C10 Voucher policy** — fixed codes or unique Shopify codes; server-side awarding.
- [ ] **C11 Validation limits** — maximum score and minimum duration per game, run-token lifetime, rate limits (B2–B4).
- [ ] **C12 Customer reference** — pseudonymous reference only, or also the Shopify customer id; player row created
  at first submission or at first login ([`database-schema.md`](database-schema.md) §4).
- [ ] **C13 Existing local scores** — discard, or import as «unverified» (never ranked)
  ([`database-schema.md`](database-schema.md) §12).
- [ ] **C14 Play windows** — when each game can be played and which runs count (e.g. one week from its Advent Sunday,
  or until the end of the campaign) ([`database-schema.md`](database-schema.md) §6).
- [ ] **C15 Seasons** — only Advent 2026, or prepared for later campaigns kept separate.
- [ ] **C16 Rules freeze** — may voucher thresholds (`TIERS`) or the rank-point formula change once the campaign has
  started? A change alters historical rank points; `rules_version` per run makes it visible
  ([`database-schema.md`](database-schema.md) §10). The Geschenkturm thresholds were already recalibrated once
  (15./16.11.2026, before launch).

Raw scores are never summed for the leaderboard: the total stays `totalRankPoints` (A2), per season.
