# AGENTS.md — ESPN Playoff Hunter

This file is the canonical agent briefing for the **ESPN Playoff Hunter** workspace (`/Users/scottlemoine/Desktop/playoff-hunter`). Read this before making edits.

---

## 1. Workspace Overview (Two Projects)

This workspace contains two closely related ESPN Fantasy Football Week 14 playoff scenario web apps sharing the same solver engine:

### A. Public Static App — Root (`/`)
- **Target League (default)**: ESPN League `385446` (*BeertasticExtraordinaryBoltBros*, 12-team, 6 playoff spots, 2 first-round byes, 14-week regular season, `TOTAL_POINTS_SCORED` tiebreaker).
- **Architecture**: 100% static HTML/CSS/JS — **zero backend, zero build step, zero npm dependencies**.
- **Data Fetching**: Browser fetches live data directly from ESPN's Fantasy API (`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/{leagueId}?view=mSettings&view=mTeam&view=mMatchup&view=mMatchupScore&view=mStandings`). ESPN reflects `Origin` in `Access-Control-Allow-Origin`, so public leagues work directly over CORS.
- **Hosting & Git**:
  - Public GitHub repo: `https://github.com/splemoine8/playoff-hunter` (`main` branch)
  - Cloudflare deployment: `https://playoff-hunter.scott-348.workers.dev/` (auto-deploys on push to `main`)
  - GitHub Pages: `https://splemoine8.github.io/playoff-hunter/` (auto-deploys from `main` root)

### B. Local-Only Private League App — `league-456352/`
- **Target League (default)**: Private ESPN League `456352`.
- **Architecture**: Same static frontend + a local Python 3 proxy server (`league-456352/server.py`, default `127.0.0.1:8766`) that forwards `GET /api/espn` to ESPN with `espn_s2` and `SWID` cookies.
- **Auth Handling**: Reads cookies from `X-ESPN-S2` / `X-ESPN-SWID` headers (stored in browser `localStorage` under `local456352_espn_s2` and `local456352_swid`) or `ESPN_S2` / `ESPN_SWID` environment variables.
- **Security**: `league-456352/` is **local-only and untracked**. **NEVER** commit `espn_s2` / `SWID` cookie values, `.env` files, or private league credentials to git.

---

## 2. File Map

| Path | Role |
| :--- | :--- |
| `index.html` | App shell, header actions (refresh/share/settings), `Show matchups` switch, `Playoff Berth` / `1st-Round Bye` / `Sacko Tracker` tabs, team picker, clinched/status banner container, league settings modal. |
| `styles.css` | Carbon charcoal (`#0b0d10` / `#14171c`) + championship gold (`#fbbf24` / `#f59e0b`) theme, emerald clinched states, crimson Sacko callout & 3-round SVG tournament bracket layout. |
| `solver.js` | Global `ClinchSolver` IIFE module: exact prime-implicant clinch scenario solver, bye-count helper, and win-probability estimator. |
| `app.js` | State management, ESPN API parsing, URL query param sync (`leagueId`, `season`, `team`, `tab`), card/matchup/bracket rendering, `localStorage` team persistence, and avatar fallbacks. |
| `README.md` | User-facing overview and free static hosting instructions. |
| `league-456352/server.py` | Local Python HTTP server + `/api/espn` cookie-authenticated proxy for private league `456352`. |
| `league-456352/{index.html,styles.css,solver.js,app.js}` | Local-only private-league variant (includes `espn_s2`/`SWID` inputs in settings modal; does not currently include the Sacko Tracker tab unless synced). |

---

## 3. Core Architecture & Invariants

### Clinch Solver (`solver.js` — `ClinchSolver`)
- `solveForTeam(targetId, K, teamsById, matchups)`:
  - Computes exact minimal sufficient conditions (**prime implicants**) for `targetId` to finish in the **top `K`** teams after the final regular-season week under **Total Points For (`PF`)** tiebreakers (assumes no Week 14 ties).
  - Enumerates all $2^{M_{\text{rel}}}$ win/loss outcomes of relevant matchups, finds required tied-team PF beats, then minimizes via resolution + subsumption until fixed point.
  - Special-cases `targetId`'s own opponent: formats `Win by X+` (if trailing in PF) or `Lose by less than X` (if leading in PF), and avoids merging across `targetId`'s own matchup when the opponent is in the points set.
  - Returns `{ status: 'CLINCHED' | 'CONTENDING' | 'ELIMINATED', clauses, relevantMatchupIds }`.
- `getByeCount(playoffTeamCount)`: Returns `nextPow2(P) - P` (e.g., `6 -> 2`, `7 -> 1`, `4/8 -> 0`).
- `computeWinProb(matchup, side)`: Uses `1 / (1 + exp(-diff / 25))` clamped to `1..99` (or `100`/`0` once `matchup.winner` is `HOME`/`AWAY`).
- **Keep `solver.js` pure and dependency-free**: It must work identically in both the root static app and `league-456352/`.

### Tabs & Views (`app.js`)
1. **`Playoff Berth` (`mode: "playoff"`)**: Solves for `K = playoffTeamCount`. Shows contending team cards (pinning `YOUR TEAM` to top), thin emerald clinched banner if selected team has already clinched (with a `View 1st-Round Bye scenarios →` jump button when applicable), plus compact `Already Clinched` and `Eliminated` grids.
2. **`1st-Round Bye` (`mode: "bye"`)**: Hidden if `byeCount === 0`; solves for `K = byeCount`.
3. **`Sacko Tracker` (`mode: "sacko"`)**:
   - **Punishment Callout**: *"The Phantom of the Sacko"* musical theater audition punishment box (do not alter the user's exact punishment wording unless asked).
   - **Projected Losers Bracket (`Seeds #7–#12`)**: Fixed-geometry `688×530px` 3-column tournament bracket inside `.bracket-scroll` (`overflow-x: auto`) with an overlaid SVG (`viewBox="0 0 688 530"`) drawing rounded orthogonal connectors. Round 1: `#12 vs BYE`, `#9 vs #8`, `#11 vs BYE`, `#7 vs #10`; Semis: `#12 vs TBD (Loser Rd 1)`, `#11 vs TBD (Loser Rd 1)`; Sacko Bowl: `TBD (Loser Rd 2) vs TBD (Loser Rd 2)`.
   - **Avoid the Sacko Bye**: Runs `solveForTeam(team.id, totalTeams - 2, ...)` to show Week 14 scenarios to finish Top 10 and avoid auto-advancing to the Sacko Semis.
   - **Selected Team Banner**: Green `SAFE` banner if selected team clinched playoffs; crimson `IN DANGER` banner if locked into the Sacko bracket.

### Design & Security Rules
- **No Sleeper Blue**: Root app intentionally uses **carbon charcoal + championship gold** (`--bg-deep: #0b0d10`, `--bg-card: #14171c`, `--accent: #fbbf24`), NOT Sleeper's navy/teal.
- **XSS Safety**: Always wrap team names, league names, and user inputs in `escapeHtml()` before interpolating into HTML strings.
- **HTTPS Avatar Safety**: `renderAvatar()` intentionally skips non-`https://` logo URLs (legacy `http://` links break on HTTPS origins) and attaches an `onerror` fallback to a colored monogram circle.
- **Bracket Geometry Coupling**: If you change `.b-match` height (`118px`), width (`200px`), or `top`/`left` offsets in `app.js` / `styles.css`, you **must** update the matching SVG `<path>` coordinates in `renderSackoBracket()` in `app.js`.

---

## 4. Local Development & Verification

### Root Static App (League 385446)
```bash
python3 -m http.server 8765
# Open http://localhost:8765
# Useful URL params: ?team=10, ?tab=sacko, ?tab=bye, ?leagueId=385446&season=2026
```

### Private League App (League 456352)
```bash
python3 league-456352/server.py
# Open http://localhost:8766 (set espn_s2 & SWID in the gear modal or env vars)
```

### Verification Checklist Before Pushing
1. Load the app locally in a browser and confirm **0 console errors** and **0 failed network requests**.
2. Check all three tabs (`Playoff Berth`, `1st-Round Bye`, `Sacko Tracker`) and toggle `Show matchups` ON/OFF.
3. Test selecting a clinched team (`?team=10`), a bubble team (`?team=13`), and a Sacko-locked team (`?team=8`).
4. On `Sacko Tracker`, verify the 3-column SVG bracket lines align with box midpoints and scroll cleanly on mobile viewports.
5. Run `git status` to ensure `league-456352/` and any credentials remain untracked before committing and pushing to `origin main`.

---

## 5. Deployment

Pushing to `main` on `splemoine8/playoff-hunter` automatically deploys to both:
- **Cloudflare**: `https://playoff-hunter.scott-348.workers.dev/`
- **GitHub Pages**: `https://splemoine8.github.io/playoff-hunter/`

No build step is needed; the root static files are served directly.
