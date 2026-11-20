# Homepage `/start` — structure and behaviour

Status 20.11.2026: redesigned and verified locally (desktop, mobile, reduced motion). **Client visual approval:
PENDING CLIENT DECISION**; the homepage is not frozen yet. `/` redirects to `/start` (HTTP 307).

## 1. Page states

The page (`src/routes/start.tsx`) asks the server for the login status (`getAuthStatus`) and shows one of these
states. The player profile always comes from Shopify (`docs/shopify-auth.md` §4c), never from local storage.

| State | When | What is shown |
|---|---|---|
| Waiting | status not yet known | hero with reserved, invisible sign-in area (no layout jump) |
| Welcome | not signed in | hero «Vier Advente, vier Spiele.», «Mit Switcher-Konto anmelden», four game cards, leaderboard area, «So machst du mit» |
| Welcome form | signed in, no player profile yet | «Willkommen!» form: player name (2–20 characters), terms acceptance (required), newsletter (optional). Saved via `POST /auth/profile` |
| Hub | signed in with profile | greeting with the player name, «Aktuelles Spiel öffnen», «Abmelden», game cards, leaderboard area, «Meine Gutscheine» |
| Forwarding | signed in with profile and a valid `returnTo` (e.g. after login from a game) | page is replaced by the requested game |

Notices from the login (`?auth_error=…`, `?auth=…`) are shown as German text in the hero.

## 2. Components

| File | Role |
|---|---|
| `src/routes/start.tsx` | page, states, login/logout actions, welcome form, vouchers, «So machst du mit» |
| `src/components/home/PageBackdrop.tsx` | fixed page background: green gradient, snow in three depths, stars, glints, rare sparkles (decorative, `aria-hidden`) |
| `src/components/home/HeroDecor.tsx` | hero decoration: snow, moon, stars, small sleigh |
| `src/components/home/GameCard.tsx` | game card (whole card is a button that opens the dialog) |
| `src/components/home/GameDialog.tsx` | game detail dialog (Radix Dialog) |
| `src/components/home/GameArt.tsx` | game screenshot with a fallback surface if the image is missing |
| `src/components/home/Leaderboard.tsx` | leaderboard area; currently always «Die Rangliste ist bald verfügbar» (no data source) |
| `src/lib/home/games-content.ts` | per game: screenshot, image focus, «So geht's» steps (taken word for word from each game's own start hint), date label |
| `src/lib/leaderboard.ts` | ranking logic (ties, movement) and states; used with `NO_LEADERBOARD` until a database exists |
| `src/styles/home.css` | all homepage styles (loaded only on `/start`) |
| `public/assets/07_Startseite/screen_<spiel>.webp` | real screenshots of the four games (390×844 logical, @2x) |

Game name, Advent number, date, short description and route come unchanged from `src/game/games.ts`.

## 3. Game cards and dialog

- **Cards:** one design for all four games. The scene fades into a dark surface in the game's own colour
  (`--card-tint`, mixed 58 % with Switcher black); a gold Advent number like a calendar door; «1. Advent · date»,
  name, short description, «Details ansehen». «Aktuell» marks the current game. Hover effects only on devices with a
  mouse (`@media (hover: hover)`).
- **Dialog:** large landscape window on desktop with the whole game screen in a phone frame; on mobile the scene is a
  banner and the two buttons stay pinned at the bottom. The close button sits outside the scrolling content, so it
  is always visible. The background is darkened and blurred, and the animated page background pauses.
- **Dialog actions:**

| Situation | «Jetzt spielen» | «Deine Punkte ansehen» |
|---|---|---|
| signed in | opens the game | opens `/ergebnis/<spiel>` if this game was played on this device; otherwise disabled with «Noch keine Runde gespielt – deine Punkte erscheinen nach dem ersten Spiel.» |
| not signed in | «Anmelden und spielen» → Shopify login, then back to the game | Shopify login, then the results page |
| login not configured | disabled, «Die Anmeldung ist noch nicht eingerichtet.» | disabled |

No sample or invented scores or rankings are shown anywhere.

## 4. Design rules

- Colours only from the Switcher tokens in `src/styles.css` (green `#577b67`, yellow, black, white, deep blue).
- **The page background is never lighter than Switcher green**, so white headings keep at least ~4.7:1 contrast
  (`src/test/home-backdrop.test.tsx` checks the tokens). Card titles on the card surface ≥ 7:1, card text ≥ 4.5:1
  (measured in Chrome).
- The dialog itself stays bright (white).
- `backdrop-filter`: write only the standard property; the CSS optimiser otherwise reduces it to the `-webkit-`
  form, which Chrome ignores.
- Dialog CSS variables are also defined on `.home-dialog` and `.home-overlay`, because the dialog renders in a portal
  outside `.home`.

## 5. Accessibility and motion

- Keyboard: Enter opens a card's dialog, focus starts on the main action, Tab stays inside the dialog, Escape /
  close button / click outside close it, focus returns to the card (`returnFocus`, because the dialog has no Radix
  trigger).
- Decorative layers are `aria-hidden`. A missing card image is decorative; in the dialog it stays a named image.
- `prefers-reduced-motion`: no snow, sleigh, glints, sparkles, sheen or pulse; stars and glow stand still; the dialog
  only fades briefly.
- Performance: animations use only `transform`/`opacity`; snow is one tiled layer per depth; the background is
  memoised and never re-renders. Measured 60 fps on a throttled mobile profile, layout shift 0.

## 6. Translation safety (Chrome page translation)

Chrome's translation replaces text nodes, which can crash React updates. Rules used here:
dynamic text as one string per element; elements that swap in the same place get their own `key`. The hero's two
states use `<Fragment key="hub">` / `<Fragment key="welcome">` — without the keys, saving the welcome form with
translation on showed the error screen (D1, fixed and re-tested in a real browser on 20.11.2026).

## 7. Tests and verification records

Tests: `src/test/home-page.test.tsx`, `home-content.test.ts`, `home-cards-dialog.test.tsx`,
`home-backdrop.test.tsx`, `leaderboard.test.tsx`, `game-art.test.tsx`, `start-translation.test.tsx`,
`root-redirect.test.tsx`.

Verification reports (project folder `_verification/`): `home-redesign-2026-11-20`, `home-background-2026-11-20`,
`home-cards-2026-11-20`, `d1-translation-fix-2026-11-20`, `root-redirect-gameart-2026-11-20`.

## 8. Open items

- Client visual approval of the homepage, then freeze manifests — PENDING CLIENT DECISION.
- Live leaderboard (needs a game database and leaderboard rules) — PENDING CLIENT DECISION.
- «Meine Gutscheine» shows the fixed per-game codes from this device only — voucher policy PENDING CLIENT DECISION.
- Real-device check (physical iPhone / Android) not done yet; all measurements are emulated.
