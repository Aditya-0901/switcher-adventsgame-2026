<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- All game graphics are mapped in `src/game/assets.ts` (PNG or SVG files under `public/assets/<folder>/`, drawn at explicit logical size) with placeholder shapes as fallback — so missing art never breaks gameplay; gull animation and body geometry share helpers in the game config to keep mirrored collisions aligned.
- Every game uses `GameShell` + `PhoneFrame` (logical 390×844 canvas, scaled) — keeps HUD, hearts, hints and toasts identical across games.
- Game data (scores, best scores, vouchers) is stored in the browser only, via `src/game/storage.ts`; there is no game database yet. The server side covers Shopify customer login (`src/lib/auth/*`, server routes `/auth/*`, encrypted session cookies) and the player profile, stored in the Shopify customer metafield `custom.switcher_advent_profile` — see `docs/shopify-auth.md`. Local data is separated per customer account (`src/lib/account/local-cache.ts`).
- Sprite collision masks live in `src/game/collision.ts`, derived from PNG alpha and transformed exactly like rendered sprites; cached masks and shape fallbacks keep collision consistent when art loads.
- Gift tower placement and per-support centre-of-mass rules live in `src/game/stacking.ts`; gameplay and rule tests share these functions to prevent visual/physics drift.
- Per-game difficulty curves and scoring live in `src/game/<spiel>.config.ts` (tauchgang, farbenlager, geschenkturm, bescherung) — gameplay, tests and balancing simulations share one source.
- Tauchgang is split into rules (`tauchgang.config.ts`), simulation (`tauchgang.core.ts`, no DOM drawing), day/night cycle (`tauchgang.daynight.ts`, pure functions of game time) and drawing (`tauchgang.scene.ts`); `src/sim/tauchgang-bot.ts` plays the real core for fairness/long-session tests — keeps rules testable and the renderer free of gameplay decisions.
- Series rewards live in `src/game/heart-series.ts` and are shared by games and simulations; GameShell displays progress and animates/sounds explicit reward toasts so batched life changes cannot hide a reward.
- Farbenlager uses printed box variants selected centrally in assets.ts; box openings, label-trap checks and swipe-to-box direction (swipeTarget) live in its config so rendering, sorting and controls stay aligned and testable.
- All audio goes through `src/game/sound.ts`: uploaded files are CDN pointers in `src/assets/sounds/<key>.mp3.asset.json` (music_<spiel>, amb_<spiel>, effect files mapped via SFX_FILES, loudness via TRIM), synth tones as fallback; music via its own GainNode; GameShell handles start/hearts/game-over sounds and the mute button — keeps sound consistent and swappable.
- Mobile layout lives in `src/game/viewport.ts`: the stage is always 390 logical px wide and exactly as tall as the visible viewport (PhoneFrame passes safe areas on). Fairness rule: game logic always runs in the 844 reference coordinates so every timing is identical on every screen — Tauchgang/Bescherung render through a uniform `worldView` (k ≤ 1, bottom/right anchored), Farbenlager maps the 500-px reference belt onto the real belt, Geschenkturm scales drop gravity with its shorter fall gap; decorative randomness uses `decoRandom` so screen size never shifts the gameplay random sequence. 844 reproduces the original layout.
