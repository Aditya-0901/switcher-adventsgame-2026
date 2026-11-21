<div align="center">

<img src="public/assets/00_Gemeinsam/wal_muetze.png" alt="Switcher whale with a Santa hat" width="150">

# Switcher Adventsgame 2026

**Vier Advente · vier Spiele.** Four browser mini-games for Switcher's Advent season — one per Advent Sunday.
Players sign in with their Switcher (Shopify) customer account, play, collect points and unlock Switcher vouchers.

![React 19](https://img.shields.io/badge/React-19-577b67?logo=react&logoColor=white)
![TanStack Start](https://img.shields.io/badge/TanStack-Start-577b67)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-577b67?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-577b67?logo=tailwindcss&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-577b67?logo=vite&logoColor=white)
![Vitest 4](https://img.shields.io/badge/Vitest-4-577b67?logo=vitest&logoColor=white)
![Shopify Customer Account API](https://img.shields.io/badge/Shopify-Customer_Account_API-577b67?logo=shopify&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-577b67?logo=cloudflare&logoColor=white)

</div>

> [!IMPORTANT]
> **Live Testing Prototype:** <https://switcher-advent-preview.pratapadi2005.workers.dev/>
>
> | Environment | State |
> |---|---|
> | **Cloudflare preview** (temporary, client review and testing) | **Deployed and live** since 21.11.2026 — Cloudflare Workers, Worker `switcher-advent-preview`, runs independently of the developer's computer |
> | **Production** (public launch) | **Not deployed.** Hosting route, final domain and production Shopify store are **PENDING CLIENT DECISION** |
>
> The preview is **password-protected** by a server-side gate (the shared review password is handed out separately and
> is never written in this repository) and has **Shopify customer login integrated**.
> Details: [Live testing prototype](#live-testing-prototype-cloudflare-preview)
> · [Project status](#project-status-and-production-readiness) · [`docs/deployment.md`](docs/deployment.md) ·
> handover [`docs/HANDOVER.md`](docs/HANDOVER.md) · history [`CHANGELOG.md`](CHANGELOG.md).

## Contents

- [Project overview](#project-overview)
- [The four games](#the-four-games)
- [Design and game improvements](#design-and-game-improvements)
- [Pages and routes](#pages-and-routes)
- [System architecture](#system-architecture)
- [Shopify authentication](#shopify-authentication)
- [Player journey](#player-journey)
- [Data ownership and security](#data-ownership-and-security)
- [Live testing prototype (Cloudflare preview)](#live-testing-prototype-cloudflare-preview)
- [Testing and verification](#testing-and-verification)
- [Project status and production readiness](#project-status-and-production-readiness)
- [Database architecture (proposed, not implemented)](#database-architecture-proposed-not-implemented)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Development](#development)
- [Documentation](#documentation)

## Project overview

Switcher Adventsgame 2026 is an Advent campaign for Switcher's Shopify shop: four short mobile-first browser games,
one per Advent Sunday (29.11., 06.12., 13.12. and 20.12.2026). The current game is chosen by date
(`currentGame()` in [`src/game/games.ts`](src/game/games.ts)).

- **Players** sign in with their Switcher customer account through Shopify's hosted login (new customers get an
  account in the same step), choose a player name once, then play.
- **Each game** awards points; reaching a game's thresholds unlocks voucher codes for 5 / 10 / 20 / 30 % on the
  results screen and in «Meine Gutscheine» on the homepage.
- **Architecture:** a server-rendered TanStack Start application with canvas games in the browser and Shopify login
  on the server — see [System architecture](#system-architecture).
- The project is a **Lovable project** (see [`AGENTS.md`](AGENTS.md)); source code is in a private GitHub repository.

## The four games

| Screen | Advent | Game | What you do | Voucher thresholds (5 / 10 / 20 / 30 %) |
|---|---|---|---|---|
| <img src="public/assets/07_Startseite/screen_tauchgang.webp" alt="Tauchgang screenshot" width="90"> | 1 · 29.11.2026 | **Tauchgang**<br>`/spiel/tauchgang` | Wal taucht unter dem Eis, sammelt Produkte und holt in Eislücken Luft. | 130 / 200 / 280 / 420 |
| <img src="public/assets/07_Startseite/screen_farbenlager.webp" alt="Farbenlager screenshot" width="90"> | 2 · 06.12.2026 | **Farbenlager**<br>`/spiel/farbenlager` | Produkte auf dem Förderband per Wisch in die richtige Farbkiste sortieren. | 550 / 900 / 1500 / 2600 |
| <img src="public/assets/07_Startseite/screen_geschenkturm.webp" alt="Geschenkturm screenshot" width="90"> | 3 · 13.12.2026 | **Geschenkturm**<br>`/spiel/geschenkturm` | Pendelnde Pakete im richtigen Moment auf den Rücken des Wals stapeln. | 440 / 750 / 1900 / 2550 |
| <img src="public/assets/07_Startseite/screen_bescherung.webp" alt="Bescherung screenshot" width="90"> | 4 · 20.12.2026 | **Bescherung**<br>`/spiel/bescherung` | Vom Schlitten aus Geschenke in die Kamine der vorbeiziehenden Häuser werfen. | 300 / 500 / 650 / 850 |

Descriptions and thresholds come from [`src/game/games.ts`](src/game/games.ts) (`GAMES`, `TIERS`); screenshots are the
real game screens used on the homepage. Every game runs in the shared `GameShell` + `PhoneFrame` (logical 390 × 844
canvas) with its own rules file `src/game/<spiel>.config.ts` and results screen
`src/components/game/<Spiel>Result.tsx`. All four games were play-tested and **accepted by the client and frozen**
(SHA-256 manifests, 17.11.2026); nothing in their gameplay, scoring or vouchers has changed since.

### 1 · Tauchgang

The whale dives under the ice, steers around obstacles, collects Switcher products and surfaces in breathing holes to
refill its oxygen.

- Rules, simulation and drawing are separated: `tauchgang.config.ts` (rules), `tauchgang.core.ts` (simulation, no
  DOM), `tauchgang.daynight.ts` (day/night as pure functions of game time), `tauchgang.scene.ts` (drawing),
  `tauchgang.fx.ts` (effects). A bot (`src/sim/tauchgang-bot.ts`) plays the real core for fairness and
  long-session tests.
- Visuals: continuous day → golden hour → sunset → night → dawn cycle; breathing spaces with fountain and air ring;
  oxygen gauge with refill glow; heart loss with crack and shards in the HUD, heart pickups with a golden pop;
  products fly to the score with sparkles; the whale sinks on game over.
- Redesigned results screen: voucher track of pearls (earned this run / already secured by the personal best / the next
  reward with the points still missing).

### 2 · Farbenlager

Products arrive on a conveyor belt in a warehouse; the player swipes each into the box of the matching colour.

- Printed box variants are chosen centrally in `assets.ts`; box openings, the label-trap check and the
  swipe-to-box direction (`swipeTarget`) live in `farbenlager.config.ts`, so rendering, sorting and controls agree.
- Rules: 10 / 5 points × multiplier (×2 from 5, ×3 from 10, ×4 from 20 in a row); 10 correct actions in a row earn a
  heart (up to 3) or a bonus; between 1500 and 2599 points labels can deceive (label trap, with a one-time teaching
  pause); belt speed capped at 300 px/s from 130 s; 13 product photos.
- Robust input: one active pointer, a cancelled or blurred gesture is discarded, a second finger cannot hijack a swipe.
- Warehouse-style results screen without ranking; compact arrangement on tablets.

### 3 · Geschenkturm

Gifts swing from a crane; the player drops each at the right moment to stack a tower on the whale's back.

- Restructured into `geschenkturm.config/.core/.scene/.decor/.gifts.ts`; placement and per-support centre-of-mass
  rules in `src/game/stacking.ts`, shared by gameplay and tests (no visual/physics drift).
- Gameplay fixes (landing calculation, ±6 px tolerance, misses, collapse, rotation, frame-rate independence, round
  state, separate random streams); in the human-model study a skilled player achieves four perfect landings in a row in
  90 % of games.
- Christmas «Hafen-Geschenkwerkstatt» (harbour gift workshop): scenery, crane, lights, snow, birds, fish, the whale,
  HUD, effects and a wide-screen backdrop; a mix of six new wrapping papers plus the original parcel art.
- Voucher thresholds recalibrated after the fixes (Option C, chosen by the client): 440 / 750 / 1900 / 2550.
- Dedicated results screen without fake ranking.

### 4 · Bescherung

From Santa's sleigh the player throws gifts into the chimneys of houses passing below.

- **«Schlittenfahrt» visual direction** (approved by the client): sleigh with Santa and reindeer, the whale with a
  Santa hat, six house styles, road, crescent moon and stars; painters in `bescherung.village.ts` /
  `bescherung.sleigh.ts`, scene in `bescherung.scene.ts`, with bitmap caches.
- **Original pull-and-release throw:** drag direction = throw direction, drag length 20–200 px = power; the aiming
  arc appears only while pulling; a tap never throws; keyboard aiming with arrows and Space/Enter.
- Frame-rate-independent physics with sub-steps and exact chimney contact (identical results at 30 / 60 / 120 / 144 Hz);
  wind from 60 s, gulls, streaks; game speed raised by 6 % (`SPEED_SCALE` 1.06).
- Results screen in the sleigh theme, no ranking.

## Design and game improvements

Cross-cutting work, verified in the code and in the verification reports (project folder `_verification/`):

| Area | What is implemented | Where |
|---|---|---|
| Shared game frame | `GameShell` + `PhoneFrame`: identical HUD, hearts, hints, toasts, pause and mute button in all games; per-game themes (e.g. «workshop», «sleigh») | `src/components/game/` |
| Series rewards | heart / bonus rewards for streaks, shared by games and simulations; reward toasts are animated and sounded explicitly so batched life changes cannot hide a reward | `src/game/heart-series.ts`, `GameShell.tsx` |
| Animations and effects | day/night cycle and particle effects (Tauchgang), warehouse belt (Farbenlager), harbour workshop scene (Geschenkturm), sleigh-ride village (Bescherung); count-up and voucher-track animations on the results screens | `src/game/*.scene.ts`, `*Result.tsx` |
| Sound | one sound module: uploaded music, ambience and effect files (CDN pointers `src/assets/sounds/*.asset.json`), loudness trims, music on its own gain node, synthesized tones as fallback; GameShell plays start / heart / game-over sounds; mute is remembered per device | `src/game/sound.ts` |
| Responsive layout and fairness | the stage is always 390 logical px wide and exactly as tall as the visible viewport (safe areas respected); game logic always runs in 844-px reference coordinates so timing is identical on every screen; decorative randomness never changes the gameplay random sequence | `src/game/viewport.ts` |
| Mobile compatibility | touch-first controls (tap / swipe / pull), single-pointer handling, cancel/blur safety; checked in emulated phone, tablet and desktop sizes (320–1920 px) — not yet on physical devices | game routes, `_verification/final-audit-2026-11-21/` |
| Reduced motion | `prefers-reduced-motion` is respected in GameShell, all four game routes and the homepage styles (e.g. no count-up, whale or confetti on the Farbenlager results; static homepage backdrop) | `GameShell.tsx`, `src/routes/spiel.*.tsx`, `src/styles*` |
| Performance / graphics quality | an adaptive quality governor lowers visual detail when frame times stay high and raises it again when they recover (Tauchgang, Farbenlager, Bescherung); Bescherung caches static painting in bitmaps | `QualityGovernor` in `src/routes/spiel.{tauchgang,farbenlager,bescherung}.tsx` |
| Missing art never breaks play | every graphic is mapped in `assets.ts` with placeholder shapes as fallback; collision masks from PNG alpha with shape fallbacks | `src/game/assets.ts`, `collision.ts` |
| Translation safety | Chrome page translation can no longer crash the page (dynamic text has its own element; keyed hero states on `/start`) | `src/test/translation-safety.test.tsx`, `start-translation.test.tsx` |

## Pages and routes

| Route | Purpose | Access |
|---|---|---|
| `/` | Redirects to `/start` (HTTP 307) | public (on the preview: behind the password gate) |
| `/start` | Homepage: sign-in, first-visit welcome form, game cards and dialogs, leaderboard area, vouchers | public (preview: gate) |
| `/spiel/<spiel>` | One of the four games | Shopify login (checked on the server) |
| `/ergebnis/<spiel>` | Results screen: score, personal best, voucher track | Shopify login (checked on the server) |
| `/auth/login` · `/auth/callback` | Start and finish the Shopify login | server routes |
| `/auth/profile` | Save the welcome form (POST, same origin) | valid session + onboarding cookie |
| `/auth/logout` | Log out locally and at Shopify (POST, same origin) | server route |
| `/__sw-gate` | **Preview only** (deployment tooling, not in this repo): password form target; `/__sw-gate/logout` clears the gate cookie | public |

## System architecture

How the parts connect. Dashed lines cross a trust boundary; nothing in this picture is a database. On the preview,
every request first passes the password gate ([Live testing prototype](#live-testing-prototype-cloudflare-preview)).

```mermaid
flowchart TB
    subgraph B["Browser — player's device (untrusted)"]
        UI["React app<br/>/start · /spiel/* · /ergebnis/*"]
        G["Four game modules<br/>Tauchgang · Farbenlager · Geschenkturm · Bescherung"]
        R["Results and vouchers<br/>/ergebnis/… · «Meine Gutscheine»"]
        I["Account isolation<br/>local-cache.ts"]
        LS[("localStorage<br/>switcher-advent:*")]
    end

    subgraph S["Game server — TanStack Start on a Cloudflare Worker (trusted)"]
        GU["Route guards<br/>spiel.tsx · ergebnis.tsx"]
        AR["Auth routes<br/>/auth/login · callback · logout · profile"]
        SEC[("Secrets<br/>client secret · SESSION_SECRET")]
    end

    subgraph SH["Shopify (trusted, external)"]
        HL["Hosted customer login"]
        API["Customer Account API<br/>OpenID Connect + GraphQL"]
        MF[("Customer metafield<br/>custom.switcher_advent_profile")]
    end

    UI -.->|"sign in"| AR
    AR -.->|"302 redirect"| HL
    HL -.->|"authorization code"| AR
    AR -.->|"code exchange · GraphQL"| API
    API --- MF
    SEC --> AR
    AR -.->|"encrypted HttpOnly cookies"| UI
    UI -.->|"status check (server function)"| GU
    GU -.->|"accountTag (HMAC, no customer id)"| I
    I --> LS
    UI --> G
    G -->|"recordScore()"| LS
    LS --> R

    classDef trusted fill:#577b67,stroke:#2f4a3b,color:#ffffff
    classDef store fill:#fff6bf,stroke:#8a7a00,color:#1f1f1f
    class AR,GU,HL,API trusted
    class LS,SEC,MF store
```

- The browser never sees the client secret, tokens or the Shopify customer id — only encrypted cookies and an
  opaque `accountTag`.
- Games and result pages are protected on the **server**: without a valid session `/spiel/*` and `/ergebnis/*`
  answer with a redirect to `/start?auth=required&returnTo=…`.

## Shopify authentication

Shopify's hosted login authenticates the customer and creates new accounts; the game never handles passwords. Full
detail: [`docs/shopify-auth.md`](docs/shopify-auth.md).

- **Existing customers** sign in with their Switcher customer account (email + one-time code on Shopify's page).
- **New customers:** an unknown email makes Shopify create the customer account in the same step — the game has no
  registration page.
- **Authorization + callback:** `/auth/login` creates `state`, `nonce` and a PKCE verifier (S256), stores them in the
  encrypted one-shot cookie `__Host-sw_oauth` (10 min) and redirects to Shopify. `/auth/callback` checks `state` in
  constant time, exchanges the code on the server with the client secret **and** the PKCE verifier, and verifies the
  id_token (signature via JWKS, issuer, audience, nonce, expiry).
- **Session:** `__Host-sw_session` — AES-256-GCM sealed (keys derived per purpose from `SESSION_SECRET`), HttpOnly,
  Secure, SameSite=Lax, default 7 days. Access and refresh tokens are not kept (a new customer's access token lives at
  most 15 min in the `SameSite=Strict` onboarding cookie until the welcome form is saved).
- **Customer profile:** player name, terms version/time and newsletter preference in the customer metafield
  `custom.switcher_advent_profile` — read at every login, written once via `POST /auth/profile`. Access errors fail
  closed (no session) instead of showing the form again.
- **Logout:** POST-only and same-origin; the browser first deletes this device's account-specific game data, the server
  clears the session cookies and redirects to Shopify's `end_session_endpoint` with `id_token_hint` and
  `post_logout_redirect_uri`, so Shopify returns the player to `/start`. Without an id_token or end-session endpoint
  it goes straight to `/start?auth=logged_out`. The logout round trip at Shopify has not yet been tested against a
  real store (case O1 in [`docs/shopify-auth.md`](docs/shopify-auth.md) §7).
- **Fail closed:** missing or placeholder configuration → «nicht eingerichtet», all games locked.

| Preview URL | Value | Shopify setting |
|---|---|---|
| OAuth callback (`redirect_uri`) | <https://switcher-advent-preview.pratapadi2005.workers.dev/auth/callback> | Callback URI — required |
| Post-logout redirect (`post_logout_redirect_uri`) | <https://switcher-advent-preview.pratapadi2005.workers.dev/start> | Logout URI — if Shopify offers the field |

Both are derived from `APP_BASE_URL` (`src/lib/auth/config.server.ts`) and are set in the store's Headless →
Customer Account API → Application setup ([`docs/deployment.md`](docs/deployment.md) §5).

```mermaid
sequenceDiagram
    autonumber
    actor P as Player (browser)
    participant G as Game server
    participant S as Shopify

    P->>G: GET /spiel/tauchgang (no session)
    G-->>P: 307 /start?auth=required&returnTo=/spiel/tauchgang
    P->>G: GET /auth/login?returnTo=/spiel/tauchgang
    Note over G: create state, nonce, PKCE verifier<br/>→ encrypted cookie __Host-sw_oauth (10 min)
    G-->>P: 302 to Shopify (code_challenge S256, state, nonce)
    P->>S: hosted login: email + one-time code
    Note over S: unknown email → Shopify creates the customer account
    S-->>P: 302 /auth/callback?code&state
    P->>G: GET /auth/callback?code&state
    Note over G: check state (constant time), one-shot cookie
    G->>S: token exchange: code + client secret + PKCE verifier
    S-->>G: id_token + access token
    Note over G: verify id_token: signature (JWKS), issuer,<br/>audience, nonce, expiry
    G->>S: GraphQL: first name + metafield custom.switcher_advent_profile
    S-->>G: profile or empty

    alt Returning customer (profile exists)
        G-->>P: set __Host-sw_session · 302 /start?returnTo=/spiel/tauchgang
        P->>P: /start forwards straight to the game
    else New customer (no profile yet)
        G-->>P: set __Host-sw_session + __Host-sw_onboard (≤ 15 min) · 302 /start?returnTo=…
        P->>P: «Willkommen!» form: player name + terms
        P->>G: POST /auth/profile (same origin, JSON)
        G->>S: metafieldsSet custom.switcher_advent_profile
        S-->>G: saved
        G-->>P: updated session · onboarding cookie deleted → game
    end

    P->>G: GET /spiel/tauchgang (with session)
    Note over G: guard accepts the session
    G-->>P: game page
```

## Player journey

```mermaid
flowchart TD
    A(["Open the game<br/>/ → /start"]) --> B{"Signed in?"}
    B -->|"no"| C["«Mit Switcher-Konto anmelden»<br/>or a game card → «Anmelden und spielen»"]
    C --> D["Shopify hosted login<br/>(new email → account created)"]
    D --> E{"Player profile<br/>in Shopify?"}
    B -->|"yes"| H
    E -->|"no"| F["«Willkommen!» form<br/>player name + terms"]
    F --> E2{"Game requested<br/>before login?"}
    E -->|"yes"| E2
    E2 -->|"yes"| J
    E2 -->|"no"| H["Homepage /start<br/>greeting · game cards · «Meine Gutscheine»"]
    H --> I["Choose one of the four game cards<br/>→ detail dialog"]
    I -->|"«Jetzt spielen»"| J["Play /spiel/…"]
    J --> K["Game over → results /ergebnis/…<br/>score · personal best · voucher track"]
    K --> L["Voucher codes for reached thresholds"]
    I -->|"«Deine Punkte ansehen»<br/>(after a played round)"| K
    L --> H
```

On the preview, the shared review password is asked once per 12 hours before any of these steps.

## Data ownership and security

```mermaid
flowchart LR
    subgraph SH["Shopify owns"]
        A1["Customer identity + login"]
        A2[("Player profile<br/>custom.switcher_advent_profile<br/>name · terms version + time · newsletter preference")]
    end
    subgraph SV["Game server owns"]
        B1[("OAuth client secret<br/>SESSION_SECRET")]
        B2["Encrypted cookies<br/>__Host-sw_session · __Host-sw_oauth · __Host-sw_onboard"]
    end
    subgraph BR["Browser owns (per device)"]
        C1[("localStorage switcher-advent:*<br/>scores · best scores · vouchers")]
        C2["Isolation per customer:<br/>other account's data wiped on sign-in;<br/>logout wipes all but the mute setting"]
    end
    N["Not built: game database ·<br/>cross-device scores · live leaderboard"]

    A1 --> B2
    A2 --> B2
    B1 --> B2
    B2 -->|"accountTag only"| C2
    C2 --> C1

    classDef none fill:#f2f2f2,stroke:#999999,stroke-dasharray:4 3,color:#555555
    class N none
```

Security rules: [Shopify authentication](#shopify-authentication) above and [`docs/shopify-auth.md`](docs/shopify-auth.md) §4.
No secret is stored in this repository — `.env.example` holds names and placeholders only.

## Live testing prototype (Cloudflare preview)

**Deployed and live** (temporary client-review environment, not production):
<https://switcher-advent-preview.pratapadi2005.workers.dev/>. Full guide: [`docs/deployment.md`](docs/deployment.md).

| | |
|---|---|
| Provider | Cloudflare Workers (`workers.dev` address only; per-version preview URLs disabled) |
| Worker | `switcher-advent-preview` |
| Application build | clean build of commit `bea87b8` (Nitro `cloudflare-module` output, no source maps) |
| Bindings | Durable Object `GATE_LIMITER`, static assets `ASSETS` |
| Variables | `APP_BASE_URL`, `TEMP_DEPLOY_DISABLE_PASSWORD_GATE` |
| Secrets (names only) | `PREVIEW_PASSWORD`, `PREVIEW_GATE_SECRET`, `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID`, `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_SECRET`, `SESSION_SECRET` |
| Deployment tooling | `_tools/cloudflare-deploy/` in the project folder — **not** in this repository |

**Repository vs. tooling.** This repository contains the application only. The preview tooling (password gate,
`wrangler.jsonc`, build / stage / preflight / deploy scripts and their tests) is kept outside it, so preview-only code
never reaches Lovable, a production setup or the frozen games.

**Password gate** (`_tools/cloudflare-deploy/src/gate-core.mjs`; details [`docs/deployment.md`](docs/deployment.md) §4):

- **Separate from Shopify:** the shared review password only opens the preview; it is not a customer credential, and
  Shopify customer login still decides who may play.
- **Server-side verification:** the Switcher-branded password screen is rendered by the Worker; the password is
  compared on the server (HMAC-SHA-256, constant time) with the Worker secret `PREVIEW_PASSWORD`. Neither the password
  nor its hash reaches the browser (the app's client-side prototype screen is hidden on the preview and its hash is
  blanked out of the deployed bundle).
- **Gate session:** cookie `__Host-sw_gate` — signed, HttpOnly, Secure, SameSite=Lax, 12 hours.
- **Rate limiting:** strict counters in a Cloudflare **Durable Object** (`GateLimiter`): 5 attempts per IP per
  10 minutes, 50 in total per 10 minutes; then `429` even for the correct password.
- **Everything protected:** pages, game routes, API / server routes, JavaScript, images and sounds
  (`assets.run_worker_first`).
- **Fail closed:** missing gate secrets or limiter → `503` for every URL; limiter error → no login.

**Disable / roll back:** delete the `PREVIEW_GATE_SECRET` secret (every URL → 503), `wrangler rollback` to an earlier
version, or delete the Worker — [`docs/deployment.md`](docs/deployment.md) §8.

## Testing and verification

**Application test suite** (Vitest, [`src/test/`](src/test)): 45 test files, **690/690** passing on commit `bea87b8`
(final audit 21.11.2026, repeated in the clean deployment build); TypeScript 0 errors; production build OK. Covers game
rules and physics, simulations, storage, results screens, translation safety, Shopify login against a mock Shopify
server (real signed id_tokens, PKCE), profile flow, account isolation, routing, homepage and leaderboard UI.

**Password-gate fix, 21.11.2026** (`_verification/cloudflare-password-gate-2026-11-21/REPORT.md`, automated):

| Test | Result |
|---|---:|
| Gate unit tests | 33/33 |
| Security mutation tests | 28/28 |
| In-process integration checks | 53/53 |
| Cloudflare Workers runtime checks | 68/68 |
| Deployment preflight | Passed |

**Live checks on the preview** (automated requests and a real headless Chrome, without the real password):
password screen loads; incorrect password rejected; cross-site login attempts rejected; application routes, the four
game routes and static assets (JavaScript bundle, an image, an original MP3) protected; forged gate cookies
rejected; the browser login form shows «Passwort falsch.» for a wrong password. The strict rate limit was verified
in the local Workers runtime, not on the live site (to avoid locking out the owner's IP).

**Manual confirmation by the project owner (21.11.2026):** the live preview opens, the password works, and Shopify
customer login works.

**Earlier testing:**

- Real Shopify development-store test on 20.11.2026 via a password-protected tunnel — 11 scenarios passed
  ([`docs/shopify-auth.md`](docs/shopify-auth.md) §7a).
- Final audit 21.11.2026: responsive browser smoke check of `/start`, a game and a results page at 8 sizes
  (320–1920 px), 128/128, on the local dev server.
- Per-game browser verification in headless Chrome, emulated sizes: Tauchgang 44/44 checks and three continuous
  day/night cycles (15.11.), Farbenlager 43/43 checks (15.11.), Geschenkturm scenario replays (15.–16.11.),
  Bescherung gameplay and scenario runs (16.11.).
- Client play-tests before each game was frozen.

What has **not** been tested yet is listed under [Project status](#project-status-and-production-readiness).

## Project status and production readiness

Labels: **Implemented** = in the code · **Tested** = evidence named · **Pending client decision** = needs
Switcher's answer · **Proposed** = designed, not built.

**Implemented and tested** (results: [Testing and verification](#testing-and-verification))

| Feature | Evidence |
|---|---|
| Four games, accepted by the client and frozen | client play-tests; freeze manifests `_backups/FROZEN-ALL-FOUR-20261117-032526/`; per-game browser checks |
| Homepage `/start`: game cards, detail dialog, animated background, reduced motion, «Meine Gutscheine», leaderboard UI with empty state ([`docs/homepage.md`](docs/homepage.md)) | Vitest suites; final-audit browser check |
| Shopify login for existing and new customers, player profile metafield, server-protected game and result routes, per-customer isolation of local data | mock-Shopify test suites; manual development-store test (20.11.2026); owner confirmation on the preview (21.11.2026) |
| Cloudflare preview with server-side password gate | automated gate tests and live checks (21.11.2026) |

**Implemented, with limitations (not production-ready)**

| Topic | Current state |
|---|---|
| Scores | Stored in the browser (`localStorage`, `src/game/storage.ts`), per device, separated per customer account; logging out deletes them on that device. No cross-device scores. |
| Vouchers | Fixed, shareable codes `WAL{advent}-{pct}` (`voucherCode()` in `games.ts`), shown when a threshold is reached; **not** unique Shopify discount codes and not validated on a server. |
| Leaderboard | UI built (podium, top 10, own row) but **no data source**: the homepage shows «Die Rangliste ist bald verfügbar»; no invented players. Sample data exists only in the dev server (`?rangliste=vorschau`). |
| Customer data | Shopify stores identity and the player profile metafield; the game server keeps no customer data beyond encrypted cookies. |
| Anti-cheat | Games run in the browser; scores are not server-validated. |
| Dependencies | `bun audit` reported 28 advisories (21.11.2026); upgrade of the pinned TanStack/Vite versions deferred to pre-launch via Lovable. |

**Not yet tested**

- Complete play-throughs of all four games on the preview; physical iPhone / Android devices.
- Real-store cases still OPEN in [`docs/shopify-auth.md`](docs/shopify-auth.md) §7 (logout at Shopify, session expiry,
  cancelled login, invalid callback, cookie inspection, other browser, profile access denied, onboarding window).
- Lovable hosting and the production Shopify store.

**Pending client decision**

- Production hosting route and final domain; production Shopify store setup ([`docs/shopify-auth.md`](docs/shopify-auth.md) §6).
- Password screen at launch; what happens to the temporary preview at launch.
- Voucher codes: fixed `WAL{advent}-{pct}` or unique codes.
- Database hosting, region, retention; leaderboard rules (scope, time window, opt-in/out, moderation, anti-cheat).
- Privacy notice / terms texts; newsletter checkbox as preference or marketing consent.
- Visual approval of the homepage.

**Proposed, not implemented**

- Game database ([`docs/database-schema.md`](docs/database-schema.md)) — cross-device scores, server-side vouchers.
- Live leaderboard with server-validated scores ([`docs/leaderboard-logic.md`](docs/leaderboard-logic.md)).

Production launch checklist: [`docs/operations.md`](docs/operations.md) §8.

## Database architecture (proposed, not implemented)

> **PROPOSED — NOT IMPLEMENTED.** There is no database, no Supabase connection and no migration in this project.
> This is the planning model from [`docs/database-schema.md`](docs/database-schema.md); hosting, region, retention,
> voucher and leaderboard policies are **PENDING CLIENT DECISION**.

```mermaid
erDiagram
    PLAYERS ||--o{ GAME_RUNS : starts
    PLAYERS ||--o{ PLAYER_BEST_SCORES : "best per game"
    PLAYERS ||--o{ VOUCHERS : earns
    PLAYERS ||--o| BLOCKED_PLAYERS : "may be blocked"
    GAME_RUNS ||--o| PLAYER_BEST_SCORES : "best_run_id"
    GAME_RUNS ||--o{ VOUCHERS : "run_id"

    PLAYERS {
        uuid id PK
        text shop_domain
        text customer_ref "pseudonymous"
        text display_name
        boolean leaderboard_visible
    }
    GAME_RUNS {
        uuid id PK
        uuid player_id FK
        text game_slug
        text run_token_hash UK
        text status
        int score
        int duration_ms
    }
    PLAYER_BEST_SCORES {
        uuid player_id PK
        text game_slug PK
        int best_score
        uuid best_run_id FK
    }
    VOUCHERS {
        uuid id PK
        uuid player_id FK
        text game_slug
        int pct
        uuid run_id FK
        text code
    }
    BLOCKED_PLAYERS {
        uuid player_id PK
        text reason
    }
```

Proposed access model: server-only (the browser never talks to the database), Row Level Security on every table
with no public policies. Leaderboard rules (existing ranking code vs. proposals):
[`docs/leaderboard-logic.md`](docs/leaderboard-logic.md).

## Technology stack

| Area | Used in this project |
|---|---|
| Framework | TanStack Start + TanStack Router (file routes, server routes, server functions), React 19 |
| Language | TypeScript 5 |
| Build / server | Vite 8, Nitro → Cloudflare Worker output (via `@lovable.dev/vite-tanstack-config`) |
| UI | Tailwind CSS 4, Radix Dialog (game dialog), lucide-react icons, canvas rendering in the games |
| Data | `localStorage` with Zod validation and schema versioning (`src/game/storage.ts`); TanStack Query provider |
| Auth | Shopify Customer Account API (OpenID Connect / OAuth 2.0, confidential client, PKCE); WebCrypto for AES-GCM, HKDF, HMAC and id_token signatures |
| Hosting (preview only) | Cloudflare Workers, Durable Objects, Wrangler 4 — in the external deployment tooling |
| Tests | Vitest 4, Testing Library, jsdom; mock Shopify server for the auth flow; Node test runner + `wrangler dev` (workerd) for the deployment tooling |
| Quality | ESLint 9, Prettier 3 |

## Project structure

```text
Advent-Game-Client-Project/      (project folder; only 05_Quellcode is the Git repository)
├── 05_Quellcode/                this repository
│   ├── docs/                    project documentation (see below)
│   ├── public/assets/           game art per game (00_Gemeinsam … 07_Startseite)
│   ├── src/
│   │   ├── routes/              pages and server routes (start, spiel.*, ergebnis.*, auth.*)
│   │   ├── components/game/     GameShell, PhoneFrame, Sprite, results screens
│   │   ├── components/home/     homepage: cards, dialog, backdrop, leaderboard area
│   │   ├── assets/sounds/       pointers to the uploaded music and sound files
│   │   ├── game/                game rules, configs, cores, scenes, storage, sound, assets (frozen games)
│   │   ├── lib/auth/            Shopify login, sessions, profile (server + client parts)
│   │   ├── lib/account/         per-customer isolation of local data
│   │   ├── lib/home/            homepage content per game (screens, «So geht's» steps)
│   │   ├── sim/                 simulations / bots used by balancing tests
│   │   ├── styles/              homepage and game styles
│   │   └── test/                Vitest test suites
│   ├── .env.example             variable names with placeholders only
│   ├── CHANGELOG.md             project history
│   └── AGENTS.md                working rules (Lovable + project rules)
├── _tools/cloudflare-deploy/    Cloudflare preview tooling (not in Git)
├── _verification/               verification reports (not in Git)
└── _backups/                    pre-change snapshots, freeze manifests (not in Git)
```

## Development

```sh
npm install        # dependencies
npm run dev        # dev server
npm test           # all tests (Vitest)
npm run build      # production build → .output/

# type check (no npm script; `npx tsc` would fetch a different package)
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
```

- **Without Shopify:** `VITE_LOCAL_GAME_BYPASS=true npm run dev` simulates a login (local dev server only; inactive
  in production builds, through tunnels and on the preview).
- **With a real Shopify store:** set the variables from [`.env.example`](.env.example) in the shell, in Lovable
  Secrets or as Worker secrets — never in files or `VITE_*` variables. Procedure: [`docs/operations.md`](docs/operations.md).
- **Frozen games:** do not change their files; verify the freeze hashes after every change
  ([`docs/operations.md`](docs/operations.md) §1).

## Documentation

| Document | Content |
|---|---|
| [`docs/HANDOVER.md`](docs/HANDOVER.md) | Client handover: what was built, how to run it, what the client still decides or provides |
| [`docs/deployment.md`](docs/deployment.md) | Cloudflare preview: architecture, configuration (names only), password gate, Shopify URLs, deploy, verify, roll back |
| [`docs/shopify-auth.md`](docs/shopify-auth.md) | Login architecture, flow diagram, security, Shopify configuration, real-store test status |
| [`docs/homepage.md`](docs/homepage.md) | Homepage `/start`: states, components, dialog, design and accessibility rules |
| [`docs/operations.md`](docs/operations.md) | Commands, environment variables, secrets, rollback, tunnel tests, launch checklist |
| [`docs/database-schema.md`](docs/database-schema.md) | Game database — planning only |
| [`docs/leaderboard-logic.md`](docs/leaderboard-logic.md) | Existing ranking and rank points; proposed leaderboard rules |
| [`CHANGELOG.md`](CHANGELOG.md) | Dated project history with evidence |
| [`AGENTS.md`](AGENTS.md) | Working rules for this Lovable project |
