# Changelog — Switcher Adventsgame 2026

Organised by topic in a fixed order; each change is listed once, under the topic it belongs to, newest first, with its
date (`YYYY-MM-DD`) and evidence: a Git commit, a verification report in the project folder
(`_verification/<topic>-<date>/`) or a dated pre-change snapshot / freeze record (`_backups/<name>-<timestamp>/`).
All test results are collected under [Testing and verification](#testing-and-verification). The Git repository was
created on 2026-11-20, so earlier work is documented only by reports and snapshots. Nothing here contains secret
values.

## Git history (`main`)

| Commit | Date | Message |
|---|---|---|
| `bea87b8` | 2026-11-21 | feat: leaderboard UI, database/leaderboard plan and client handover docs |
| `22e9c99` | 2026-11-21 | docs: upgrade project README with architecture diagrams |
| `1e85612` | 2026-11-20 | Initial commit: Switcher Adventsgame 2026 |

The commit that adds this changelog («docs: finalize client handover and deployment guide») follows `bea87b8`.

## Codebase cleanup

- **2026-11-20** — The old prototype «developer overview» page at `/` was replaced by a redirect to `/start`
  (HTTP 307). (`_verification/root-redirect-gameart-2026-11-20/REPORT.md`)
- **2026-11-14** — Shared improvements and configuration clean-up before the per-game passes, recorded only as
  pre-change snapshots (no separate report): `_backups/shared-improvements-20261114-181626/` (incl.
  `eslint.config.js`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`), `_backups/root-gate-removed-20261114-180520/`,
  `_backups/local-gate-bypass-20261114-184545/`.

## Game logic and reliability

- **2026-11-17** — All four games accepted and frozen (03:25; Bescherung after the client's personal play-test);
  current freeze manifests `_backups/FROZEN-ALL-FOUR-20261117-032526/` (`FREEZE.md`; Tauchgang 14, Farbenlager 74,
  Geschenkturm 29, Bescherung 37 files, shared 16, assets 146).
- **2026-11-14** — Storage reliability and shared fixes, recorded only as pre-change snapshots:
  `_backups/storage-reliability-20261114-175712/`, `_backups/shared-fixes-20261114-183521/`.

## Tauchgang improvements

- **2026-11-15** — Final sign-off version: continuous day/night cycle (day, golden hour, sunset, night, dawn),
  breathing-space and oxygen effects, heart loss / gain effects, product collection effects, redesigned results screen
  with voucher pearls; voucher thresholds unchanged. (`_verification/tauchgang-2026-11-15/index.html`)
- **2026-11-14** — Visual pass, recorded only as a pre-change snapshot: `_backups/tauchgang-visual-20261114-191211/`.

## Farbenlager improvements

- **2026-11-15** — Warehouse design, printed box variants, fair colour change, legible labels, belt speed cap, robust
  single-pointer input, own results screen without fake ranking, compact tablet arrangement; frozen.
  (`_verification/farbenlager-2026-11-15/index.html`; `_backups/farbenlager-frozen-20261115-213643/`)

## Geschenkturm improvements

- **2026-11-16** — «Hafen-Geschenkwerkstatt» Christmas visuals (scenery, crane, lights, snow, birds, fish, whale, HUD,
  effects, wide-screen backdrop), gift artwork mix, dedicated results screen; accepted by the client after their
  play-test (18:50) and frozen. (`_verification/geschenkturm-2026-11-15/index.html`;
  `_backups/geschenkturm-frozen-20261116-184329/ACCEPTED.md`)
- **2026-11-15** — Restructure into config / core / scene / decor / gifts; gameplay fixes 1–9; voucher thresholds
  recalibrated (Option C 440 / 750 / 1900 / 2550, chosen by the client).
  (`_verification/geschenkturm-inspection-2026-11-15/PLAN.md`, `_verification/geschenkturm-2026-11-15/FIXES-PHASE.md`,
  `VOUCHER-PROPOSAL.md`)

## Bescherung redesign

- **2026-11-16** — «Schlittenfahrt» direction built into production: sleigh with Santa and reindeer, whale with hat,
  six house styles, road, moon and stars; original pull-and-release throw restored; frame-rate-independent sub-stepped
  physics with exact chimney contact; speed +6 %; sleigh-themed results screen; rules and voucher thresholds
  unchanged. (`_verification/bescherung-2026-11-16/index.html`)

## Animations and sound

- **By 2026-11-17** (no separate dated record) — Shared sound module `src/game/sound.ts`: uploaded music, ambience
  and effect files with loudness trims, music on its own gain node, synthesized fallback; GameShell start / heart /
  game-over sounds and mute button; series-reward toasts animated and sounded (`src/game/heart-series.ts`). Frozen in
  `_backups/FROZEN-ALL-FOUR-20261117-032526/shared-baseline.sha256`. Per-game animations and effects are listed under
  the four game topics above.

## Responsive design

- **2026-11-15 / 16** — Adaptive quality governor (Tauchgang, Farbenlager, Bescherung: lowers visual detail while
  frame times stay high) and Bescherung bitmap caches. (`QualityGovernor` in `src/routes/spiel.*.tsx`; Bescherung
  report)
- **By 2026-11-17** (no separate dated record) — Viewport rules in `src/game/viewport.ts` (390 logical px wide, full
  visible height, gameplay in 844-px reference coordinates so timing is identical on every screen); frozen in
  `shared-baseline.sha256`.

## Accessibility and reduced motion

- **2026-11-21** — Leaderboard place / movement badges got accessible roles (`role="img"` with label).
  (`_verification/final-audit-2026-11-21/REPORT.md`; commit `bea87b8`)
- **2026-11-20** — **Fix D1:** error screen after the welcome form with Chrome page translation; hero states on
  `/start` now keyed; regression test `start-translation.test.tsx`. GameArt fallback hidden from screen readers when
  decorative. (`_verification/d1-translation-fix-2026-11-20/REPORT.md`,
  `_verification/root-redirect-gameart-2026-11-20/REPORT.md`)
- **2026-11-20** — Homepage background with `prefers-reduced-motion` fallback (no snow, glints or sparkles; stars
  and glow static). (`_verification/home-background-2026-11-20/REPORT.md`)
- **2026-11-16 / 17** — Chrome page-translation crash fixed across the games (dynamic text in its own element;
  heart counter, streak meter, Geschenkturm centre chip, Bescherung wind badge); regression test
  `translation-safety.test.tsx`. (`_verification/bescherung-2026-11-16/AUDIT-translation-2026-11-17.md`; snapshots
  `_backups/freeze-update-translation-fix-20261116-225607/`, `_backups/freeze-update-heart-counter-20261117-013508/`)
- **2026-11-15** — Farbenlager results without count-up, whale or confetti under reduced motion.
  (`_verification/farbenlager-2026-11-15/index.html`)

## Shopify integration

- **2026-11-19** — Metafield renamed to the definition created in the store: `custom.switcher_advent_profile`.
  (`_verification/metafield-rename-2026-11-19/REPORT.md`)
- **2026-11-19** — Player profile moved from `localStorage` to the Shopify customer metafield (fixes the welcome form
  reappearing after logout), with the short-lived `SameSite=Strict` onboarding cookie and `POST /auth/profile`.
  (`_verification/profile-metafield-2026-11-19/REPORT.md`)
- **2026-11-18** — **Fix:** first-time customers who started from a game link skipped the welcome form; the callback
  now returns to `/start?returnTo=…`. (`_verification/welcome-redirect-fix-2026-11-18/REPORT.md`)
- **2026-11-17 / 18** — Shopify Customer Account API login implemented (session interrupted on 17.11., completed on
  18.11.): Headless channel, confidential client, hosted login with account creation by Shopify, login / callback /
  logout routes. (`_verification/shopify-auth-2026-11-17/REPORT.md`; snapshot
  `_backups/shopify-auth-before-20261117-042915/`)

## Authentication and session security

- **2026-11-18** — Local game data separated per Shopify customer account (HMAC `accountTag`, owner check before any
  read, logout clean-up). (`_verification/phase0-account-isolation-2026-11-18/REPORT.md`)
- **2026-11-18** — Server-only switch `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` (hides only the client-side prototype
  screen; fail closed). (`_verification/temp-gate-bypass-2026-11-18/REPORT.md`)
- **2026-11-17 / 18** — Server-side code exchange with PKCE (S256), `state` / `nonce`, full id_token verification,
  AES-256-GCM sealed `__Host-` cookies with per-purpose keys, server-side guards for `/spiel/*` and `/ergebnis/*`,
  return-path allow-list, fail-closed configuration. (`_verification/shopify-auth-2026-11-17/REPORT.md`)

## Cloudflare deployment

- **2026-11-21** — Temporary client-review preview **deployed and live** on Cloudflare Workers as
  `switcher-advent-preview`: <https://switcher-advent-preview.pratapadi2005.workers.dev/>. The application is the
  unchanged clean build of `bea87b8`. Deployment tooling outside the repository (`_tools/cloudflare-deploy/`): clean
  `git archive` build, staging with secret scan and source-map refusal, the 10 original MP3s as byte-verified copies,
  preflight (incl. `wrangler deploy --dry-run`) enforced by the deploy wrapper. Production is **not** deployed.
  (`_verification/cloudflare-password-gate-2026-11-21/REPORT.md`)
- **2026-11-21** — An earlier preparation based on Cloudflare Access was superseded by the shared-password design
  before any deployment. (`_verification/cloudflare-hosting-prep-2026-11-21/REPORT.md`)

## Password-gate security

- **2026-11-21** — **Fix:** after the first deployment every login answered `403 Forbidden`. Cause: the password page
  sent `Referrer-Policy: no-referrer`, so browsers posted the form with `Origin: null`, which the same-origin check
  refused. Now `Referrer-Policy: same-origin`, and `Origin: null` is decided by `Sec-Fetch-Site`; cross-site posts
  stay refused. Redeployed as version `2c4794ad`. (`_verification/cloudflare-password-gate-2026-11-21/REPORT.md`)
- **2026-11-21** — Server-side preview password gate: Worker-rendered Switcher password screen, HMAC constant-time
  comparison with the Worker secret `PREVIEW_PASSWORD`, signed `__Host-sw_gate` cookie (HttpOnly, Secure,
  SameSite=Lax, 12 h), strict rate limiting in a Durable Object (5 attempts / IP / 10 min, 50 in total / 10 min),
  every route and asset gated, fail closed (503) without secrets; the client-side prototype password hash is blanked
  out of the deployed bundle. (same report)
- **2026-11-21** — Local Switcher-branded password proxy for tunnel tests (`_tools/prototype-gate/`, outside the
  repository). (`_verification/prototype-gate-2026-11-21/REPORT.md`)

## Testing and verification

- **2026-11-21** — Password-gate fix: gate unit tests 33/33, security mutation tests 28/28, in-process integration
  53/53, Cloudflare Workers runtime (local workerd) 68/68, preflight passed; live checks without the password and a
  real headless-Chrome form test passed; the rate limit was verified locally, not on the live site.
  (`_verification/cloudflare-password-gate-2026-11-21/REPORT.md`)
- **2026-11-21** — Project owner confirmed on the live preview: the preview opens, the password works, Shopify
  customer login works (no per-case detail recorded). (`docs/shopify-auth.md` §7b)
- **2026-11-21** — Final delivery audit: 45 test files, 690/690 tests, TypeScript 0 errors, production build OK,
  built-handler checks 21/21 + 29/29, responsive browser smoke check of `/start`, a game and a results page at 8 sizes
  (320–1920 px) 128/128, client-bundle scan clean (no sample players, bypass flags, source maps or `console.log`),
  secret scan of tracked files and full Git history 0 hits, dependency audit 28 advisories recorded (upgrade
  deferred); password proxy unit tests 22/22. (`_verification/final-audit-2026-11-21/REPORT.md`; commit `bea87b8`)
- **2026-11-20** — Manual Shopify development-store test via a password-protected tunnel: 11 scenarios passed (new
  customer, account creation by Shopify, welcome form, profile saved, returning customer, second customer, switching
  back, Shopify Admin check, two Chrome-translation re-tests). (`_verification/shopify-real-test-2026-11-20/REPORT.md`,
  `docs/shopify-auth.md` §7a)
- **2026-11-20** — Homepage background reduced-motion browser checks 9/9 on desktop and mobile.
  (`_verification/home-background-2026-11-20/REPORT.md`)
- **2026-11-17 / 18** — Shopify login test suite against a mock Shopify server (real signed id_tokens, PKCE).
  (`_verification/shopify-auth-2026-11-17/REPORT.md`)
- **2026-11-15 / 16** — Per-game browser verification in headless Chrome on the local dev server (emulated sizes, no
  physical devices; frame-rate and memory measured for Tauchgang, Farbenlager and Bescherung): Tauchgang 44/44 checks and three continuous
  day/night cycles; Farbenlager 43/43 checks; Geschenkturm six-scenario replay and responsive check at 6 sizes in
  normal and reduced motion; Bescherung gameplay, FPS / memory and scenario runs with real touch / mouse input.
  (game reports in `_verification/tauchgang-2026-11-15/`, `farbenlager-2026-11-15/`, `geschenkturm-2026-11-15/`,
  `bescherung-2026-11-16/`)

## Homepage, leaderboard and documentation

Changes outside the topics above, kept so no history is lost.

- **2026-11-21** — Handover documentation finalised: README restructured (live preview vs. production, games, design
  improvements, security, testing, project status), `docs/deployment.md` and this changelog added, `docs/HANDOVER.md`,
  `docs/operations.md` and `docs/shopify-auth.md` updated for the Cloudflare preview. No application code changed.
  (commit «docs: finalize client handover and deployment guide»)
- **2026-11-21** — «Gesamtrangliste» premium UI (podium, top 10 + own row, movement arrows, empty state «bald
  verfügbar»); dev-only labelled preview `?rangliste=vorschau` with sample data only in the dev build.
  (`_verification/leaderboard-final-2026-11-21/REPORT.md`; commit `bea87b8`)
- **2026-11-21** — `docs/database-schema.md` (planning only), `docs/leaderboard-logic.md`, `docs/HANDOVER.md`
  (commit `bea87b8`); README with architecture diagrams (commit `22e9c99`).
- **2026-11-20** — `/start` redesigned (hero, four cards with Radix detail dialog, leaderboard area; fake ranking data
  removed), animated page background, game cards and landscape detail dialog.
  (`_verification/home-redesign-2026-11-20/`, `home-background-2026-11-20/`, `home-cards-2026-11-20/`)
- **2026-11-20** — Git repository initialised (commit `1e85612`, 372 files), afterwards pushed to the private GitHub
  repository (`origin/main`) (`_verification/github-prep-2026-11-20/REPORT.md`); documentation set with fact checks
  (`_verification/docs-2026-11-20/`).
