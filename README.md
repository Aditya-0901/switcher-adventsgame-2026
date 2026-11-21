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

</div>

> **Status 21.11.2026** — all four games are accepted by the client and frozen. Shopify login is implemented and
> tested against a real development store. There is **no game database**: scores and vouchers live in the player's
> browser. Production hosting, the production Shopify store, the database and the live leaderboard are
> **PENDING CLIENT DECISION** ([status](#project-status)). Nothing is deployed publicly.
> Client handover summary: [`docs/HANDOVER.md`](docs/HANDOVER.md).

## Contents

- [The four games](#the-four-games)
- [Pages and routes](#pages-and-routes)
- [System architecture](#system-architecture)
- [Shopify login sequence](#shopify-login-sequence)
- [Player journey](#player-journey)
- [Data ownership and security](#data-ownership-and-security)
- [Database architecture (proposed, not implemented)](#database-architecture-proposed-not-implemented)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Development](#development)
- [Documentation](#documentation)
- [Project status](#project-status)

## The four games

| Screen | Advent | Game | What you do | Voucher thresholds (5 / 10 / 20 / 30 %) |
|---|---|---|---|---|
| <img src="public/assets/07_Startseite/screen_tauchgang.webp" alt="Tauchgang screenshot" width="90"> | 1 · 29.11.2026 | **Tauchgang**<br>`/spiel/tauchgang` | Wal taucht unter dem Eis, sammelt Produkte und holt in Eislücken Luft. | 130 / 200 / 280 / 420 |
| <img src="public/assets/07_Startseite/screen_farbenlager.webp" alt="Farbenlager screenshot" width="90"> | 2 · 06.12.2026 | **Farbenlager**<br>`/spiel/farbenlager` | Produkte auf dem Förderband per Wisch in die richtige Farbkiste sortieren. | 550 / 900 / 1500 / 2600 |
| <img src="public/assets/07_Startseite/screen_geschenkturm.webp" alt="Geschenkturm screenshot" width="90"> | 3 · 13.12.2026 | **Geschenkturm**<br>`/spiel/geschenkturm` | Pendelnde Pakete im richtigen Moment auf den Rücken des Wals stapeln. | 440 / 750 / 1900 / 2550 |
| <img src="public/assets/07_Startseite/screen_bescherung.webp" alt="Bescherung screenshot" width="90"> | 4 · 20.12.2026 | **Bescherung**<br>`/spiel/bescherung` | Vom Schlitten aus Geschenke in die Kamine der vorbeiziehenden Häuser werfen. | 300 / 500 / 650 / 850 |

Descriptions and thresholds come from [`src/game/games.ts`](src/game/games.ts) (`GAMES`, `TIERS`); screenshots are
the real game screens used on the homepage. Every game runs in the shared `GameShell` + `PhoneFrame`
(logical 390 × 844 canvas) with its own rules file `src/game/<spiel>.config.ts` and results screen
`src/components/game/<Spiel>Result.tsx`.

## Pages and routes

| Route | Purpose | Access |
|---|---|---|
| `/` | Redirects to `/start` (HTTP 307) | public |
| `/start` | Homepage: sign-in, first-visit welcome form, game cards and dialogs, leaderboard area, vouchers | public |
| `/spiel/<spiel>` | One of the four games | Shopify login (checked on the server) |
| `/ergebnis/<spiel>` | Results screen: score, personal best, voucher track | Shopify login (checked on the server) |
| `/auth/login` · `/auth/callback` | Start and finish the Shopify login | server routes |
| `/auth/profile` | Save the welcome form (POST, same origin) | valid session + onboarding cookie |
| `/auth/logout` | Log out locally and at Shopify (POST, same origin) | server route |

## System architecture

How the parts connect today. Dashed lines cross a trust boundary; nothing in this picture is a database.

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
- `/` redirects to `/start` (HTTP 307).

## Shopify login sequence

Shopify's hosted login authenticates the customer and creates new accounts; the game never handles passwords. Full
detail: [`docs/shopify-auth.md`](docs/shopify-auth.md).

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

Key rules (details in [`docs/shopify-auth.md`](docs/shopify-auth.md) §4): `__Host-` cookies, HttpOnly, Secure,
AES-256-GCM with separate keys per cookie purpose; `returnTo` limited to a fixed list; logout is POST-only and
same-origin; missing configuration fails closed (all games locked); profile access errors never fall back to local
storage.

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
| Build / server | Vite 8, Nitro → Cloudflare Worker output (via `@lovable.dev/vite-tanstack-config`) |
| UI | Tailwind CSS 4, Radix Dialog (game dialog), lucide-react icons, canvas rendering in the games |
| Data | `localStorage` with Zod validation and schema versioning (`src/game/storage.ts`); TanStack Query provider |
| Auth | Shopify Customer Account API (OpenID Connect, confidential client, PKCE); WebCrypto for AES-GCM, HKDF, HMAC and id_token signatures |
| Tests | Vitest 4, Testing Library, jsdom; mock Shopify server for the auth flow |
| Quality | TypeScript 5, ESLint 9, Prettier 3 |

## Project structure

```text
05_Quellcode/
├── docs/                    project documentation (see below)
├── public/assets/           game art per game (00_Gemeinsam … 07_Startseite)
├── src/
│   ├── routes/              pages and server routes (start, spiel.*, ergebnis.*, auth.*)
│   ├── components/game/     GameShell, PhoneFrame, Sprite, results screens
│   ├── components/home/     homepage: cards, dialog, backdrop, leaderboard area
│   ├── assets/sounds/       pointers to the uploaded music and sound files
│   ├── game/                game rules, configs, storage, sound, assets (frozen games)
│   ├── lib/auth/            Shopify login, sessions, profile (server + client parts)
│   ├── lib/account/         per-customer isolation of local data
│   ├── lib/home/            homepage content per game (screens, «So geht's» steps)
│   ├── sim/                 simulations / bots used by balancing tests
│   ├── styles/              homepage styles
│   └── test/                Vitest test suites
├── .env.example             variable names with placeholders only
└── AGENTS.md                working rules (Lovable + project rules)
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

- **Without Shopify:** `VITE_LOCAL_GAME_BYPASS=true npm run dev` simulates a login (local dev server only).
- **With a real Shopify store:** set the variables from [`.env.example`](.env.example) in the shell or in Lovable
  Secrets — never in files or `VITE_*` variables. Procedure: [`docs/operations.md`](docs/operations.md).
- **Frozen games:** do not change their files; verify the freeze hashes after every change
  ([`docs/operations.md`](docs/operations.md) §1).

## Documentation

| Document | Content |
|---|---|
| [`docs/HANDOVER.md`](docs/HANDOVER.md) | Client handover: what was built, how to run it, what the client still decides or provides |
| [`docs/shopify-auth.md`](docs/shopify-auth.md) | Login architecture, flow diagram, security, Shopify configuration, real-store test status |
| [`docs/homepage.md`](docs/homepage.md) | Homepage `/start`: states, components, dialog, design and accessibility rules |
| [`docs/operations.md`](docs/operations.md) | Commands, environment variables, secrets, rollback, tunnel tests, launch checklist |
| [`docs/database-schema.md`](docs/database-schema.md) | Game database — planning only |
| [`docs/leaderboard-logic.md`](docs/leaderboard-logic.md) | Existing ranking and rank points; proposed leaderboard rules |
| [`AGENTS.md`](AGENTS.md) | Working rules for this Lovable project |

## Project status

**Implemented and tested**
- Four games — accepted by the client and frozen (hash manifests).
- Homepage `/start` with game cards, detail dialog, animated background, reduced-motion support.
- Shopify login (existing and new customers), player profile in the Shopify metafield, protected game and result
  routes, per-customer isolation of local data. Tested with automated tests and by hand against a Shopify
  development store; remaining manual cases are listed in [`docs/shopify-auth.md`](docs/shopify-auth.md) §7.

**Planned, not implemented**
- Game database ([`docs/database-schema.md`](docs/database-schema.md)) — cross-device scores, server-side vouchers.
- Live leaderboard ([`docs/leaderboard-logic.md`](docs/leaderboard-logic.md)) — the homepage shows «Die Rangliste
  ist bald verfügbar» and never invented players.

**PENDING CLIENT DECISION**
- Production hosting and final domain; production Shopify store setup.
- Prototype password screen at launch.
- Voucher codes: fixed `WAL{advent}-{pct}` per game and tier, or unique codes.
- Database hosting, region, retention; leaderboard rules (scope, time window, opt-in/out, moderation, anti-cheat).
- Privacy notice / terms texts; newsletter checkbox as preference or marketing consent.
- Visual approval of the homepage.
