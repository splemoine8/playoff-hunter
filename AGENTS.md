# AGENTS.md — Playoff Hunter (ESPN & Yahoo)

This file is the canonical agent briefing for the **Playoff Hunter** workspace (`/Users/scottlemoine/Desktop/playoff-hunter`). Read this before making edits.

---

## 1. Workspace Overview (Three Projects)

This workspace contains three closely related Fantasy Football regular-season finale clinch scenario web apps sharing the same pure-JS solver engine (`solver.js`):

### A. Public Static App — Root (`/`)
- **Target League (default)**: Public ESPN League `385446` (*BeertasticExtraordinaryBoltBros*, 12-team, 6 playoff spots, 2 first-round byes, 14-week regular season, `TOTAL_POINTS_SCORED` tiebreaker).
- **Architecture**: 100% static HTML/CSS/JS — **zero backend, zero build step, zero npm dependencies**.
- **Data Fetching**: Browser fetches live data directly from ESPN's Fantasy API (`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/{leagueId}?view=mSettings&view=mTeam&view=mMatchup&view=mMatchupScore&view=mStandings`). ESPN reflects `Origin` in `Access-Control-Allow-Origin`, so public leagues work directly over CORS.
- **Hosting & Git**:
  - Public GitHub repo: `https://github.com/splemoine8/playoff-hunter` (`main` branch)
  - Cloudflare Workers: `https://playoff-hunter.scott-348.workers.dev/` (auto-deploys on push to `main`)
  - GitHub Pages: `https://splemoine8.github.io/playoff-hunter/` (auto-deploys from `main` root)

### B. Local-Only Private ESPN App — `league-456352/`
- **Target League (default)**: Private ESPN League `456352` (*UCSB Class of 2012*, 12-team, 6 playoff spots, Week 14 finale).
- **Architecture**: Same static frontend + a local Python 3 proxy server (`league-456352/server.py`, default `127.0.0.1:8766`) that forwards `GET /api/espn` to ESPN with `espn_s2` and `SWID` cookies.
- **Auth Handling**: Reads cookies from `X-ESPN-S2` / `X-ESPN-SWID` headers (stored in browser `localStorage` under `local456352_espn_s2` and `local456352_swid`) or `ESPN_S2` / `ESPN_SWID` environment variables.
- **Security**: `league-456352/` is **local-only and gitignored**. See `league-456352/AGENTS.md` and `league-456352/README.md`.

### C. Local-Only Private Yahoo App — `yahoo-78992/`
- **Target League (default)**: Private Yahoo League `78992` (*Kooks Classic*, 12-team, 6 playoff spots, Week 14 finale).
- **Architecture**: Same static frontend + a local Python 3 proxy server (`yahoo-78992/server.py`, default `127.0.0.1:8767`) that forwards `GET /api/yahoo` to Yahoo's read-only Fantasy v2 JSON endpoint (`https://pub-api-ro.fantasysports.yahoo.com/fantasy/v2/league/{gameKey}.l.{leagueId};out=settings,standings,scoreboard?format=json`) with `Cache-Control: no-store`.
- **Auth Handling**: Reads the browser `Cookie` header from `X-Yahoo-Cookie` (stored in browser `localStorage` under `localYahoo78992_cookie`) or `YAHOO_COOKIE` environment variable. Auto-detects the logged-in manager's team (`is_current_login === "1"`) and regular-season finale week (`playoff_start_week - 1`).
- **Security**: `yahoo-78992/` is **local-only and gitignored**. See `yahoo-78992/AGENTS.md` and `yahoo-78992/README.md`.

**Hard Security Boundary**: **NEVER** commit `league-456352/`, `yahoo-78992/`, `espn_s2`/`SWID` cookies, Yahoo session cookies, `.env` files, or private league credentials to git.

---

## 2. File Map

| Path | Role |
| :--- | :--- |
| `index.html` | Root app shell, header actions (refresh/share/settings), `Show matchups` switch, `Playoff Berth` / `1st-Round Bye` / `Sacko Tracker` tabs, team picker, clinched/status banner container, league settings modal. |
| `styles.css` | Carbon charcoal (`#0b0d10` / `#14171c`) + championship gold (`#fbbf24` / `#f59e0b`) theme, emerald clinched states, right-aligned `.scenario-meta` + `.scenario-prob` badges, crimson Sacko callout & 3-round SVG tournament bracket layout. |
| `solver.js` | Global `ClinchSolver` IIFE module: exact prime-implicant clinch scenario solver, bye-count helper, win-probability estimator, and per-clause probability estimator (`computeClauseProb`). |
| `app.js` | State management, ESPN API parsing, URL query param sync (`leagueId`, `season`, `team`, `tab`), card/matchup/bracket rendering, continuous red-to-green probability formatting (`getProbColorStyle`), `localStorage` team persistence, and avatar fallbacks. |
| `README.md` | User-facing overview, features, and static hosting instructions for the root app. |
| `league-456352/` | Local-only private ESPN League `456352` app (`server.py`, `index.html`, `styles.css`, `solver.js`, `app.js`, `README.md`, `AGENTS.md`). Gitignored. |
| `yahoo-78992/` | Local-only private Yahoo League `78992` app (`server.py`, `index.html`, `styles.css`, `solver.js`, `app.js`, `README.md`, `AGENTS.md`). Gitignored. |

---

## 3. Core Architecture & Invariants

### Clinch Solver (`solver.js` — `ClinchSolver`)
- `solveForTeam(targetId, K, teamsById, matchups)`:
  - Computes exact minimal sufficient conditions (**prime implicants**) for `targetId` to finish in the **top `K`** teams after the final regular-season week under **Total Points For (`PF`)** tiebreakers (assumes no final-week ties).
  - Enumerates all $2^{M_{\text{rel}}}$ win/loss outcomes of relevant matchups, finds required tied-team PF beats, then minimizes via resolution + subsumption until fixed point.
  - Special-cases `targetId`'s own opponent: formats `Win by X+` (if trailing in PF) or `Lose by less than X` (if leading in PF), and avoids merging across `targetId`'s own matchup when the opponent is in the points set.
  - Attaches a projected probability `prob` (`0..1`) to every clause via `computeClauseProb()`, using the same logistic score-difference model (`scale = 25`) as `computeWinProb()` without double-counting coupled `Win by X+` / `Lose by less than X` bounds, and evaluating exact live outcomes once matchups are finalized.
  - Returns `{ status: 'CLINCHED' | 'CONTENDING' | 'ELIMINATED', clauses, relevantMatchupIds }`.
- `getByeCount(playoffTeamCount)`: Returns `nextPow2(P) - P` (e.g., `6 -> 2`, `7 -> 1`, `4/8 -> 0`).
- `computeWinProb(matchup, side)`: Uses `1 / (1 + exp(-diff / 25))` clamped to `1..99` (or `100`/`0` once `matchup.winner` is `HOME`/`AWAY`).
- **Keep `solver.js` pure and dependency-free**: It must remain identical across the root static app, `league-456352/`, and `yahoo-78992/`.

### Tabs & Views (`app.js`)
1. **`Playoff Berth` (`mode: "playoff"`)**: Solves for `K = playoffTeamCount`. Shows contending team cards (pinning `YOUR TEAM` to top), thin emerald clinched banner if selected team has already clinched (with a `View 1st-Round Bye scenarios →` jump button when applicable), plus compact `Already Clinched` and `Eliminated` grids.
2. **`1st-Round Bye` (`mode: "bye"`)**: Hidden if `byeCount === 0`; solves for `K = byeCount`.
3. **`Sacko Tracker` (`mode: "sacko"`, root app)**:
   - **Punishment Callout**: *"The Phantom of the Sacko"* musical theater audition punishment box (do not alter the user's exact punishment wording unless asked).
   - **Projected Losers Bracket (`Seeds #7–#12`)**: Fixed-geometry `688×530px` 3-column tournament bracket inside `.bracket-scroll` (`overflow-x: auto`) with an overlaid SVG (`viewBox="0 0 688 530"`) drawing rounded orthogonal connectors.
   - **Avoid the Sacko Bye**: Runs `solveForTeam(team.id, totalTeams - 2, ...)` to show Week 14 scenarios to finish Top 10 and avoid auto-advancing to the Sacko Semis.
   - **Selected Team Banner**: Green `SAFE` banner if selected team clinched playoffs; crimson `IN DANGER` banner if locked into the Sacko bracket.

### Scenario Probability Conditional Formatting
- Each `.scenario-row` renders `.scenario-meta` on the right containing `.scenario-prob` next to `.or-label` (fixed `min-width: 20px` and `visibility: hidden` on the final row so probability pills stay vertically aligned).
- `getProbColorStyle(prob)` smoothly interpolates HSL colors across `0%` (crimson red) → `25%` (orange) → `50%` (gold) → `75%` (green) → `100%` (emerald).

### Design & Security Rules
- **No Sleeper Blue**: Carbon charcoal + championship gold (`--bg-deep: #0b0d10`, `--bg-card: #14171c`, `--accent: #fbbf24`), NOT Sleeper's navy/teal.
- **XSS Safety**: Always wrap team names, league names, and user inputs in `escapeHtml()` before interpolating into HTML strings.
- **HTTPS Avatar Safety**: `renderAvatar()` skips non-`https://` logo URLs and attaches an `onerror` fallback to a colored monogram circle.
- **Bracket Geometry Coupling**: If you change `.b-match` height (`118px`), width (`200px`), or `top`/`left` offsets in root `app.js` / `styles.css`, you **must** update the matching SVG `<path>` coordinates in `renderSackoBracket()`.

---

## 4. Local Development & Verification

### Root Static App (Public ESPN League 385446)
```bash
python3 -m http.server 8765
# Open http://localhost:8765
# Useful URL params: ?team=10, ?tab=sacko, ?tab=bye, ?leagueId=385446&season=2026
```

### Private ESPN App (League 456352 — Local Only)
```bash
python3 league-456352/server.py
# Open http://localhost:8766 (set espn_s2 & SWID in the gear modal or env vars)
```

### Private Yahoo App (League 78992 — Local Only)
```bash
python3 yahoo-78992/server.py
# Open http://localhost:8767 (paste Yahoo Cookie header in the gear modal or YAHOO_COOKIE env var)
```

### Verification Checklist Before Pushing Root Changes
1. Load `http://localhost:8765` in a browser and confirm **0 console errors** and **0 failed network requests**.
2. Check all three tabs (`Playoff Berth`, `1st-Round Bye`, `Sacko Tracker`) and toggle `Show matchups` ON/OFF.
3. Verify red-to-green scenario probability badges align cleanly beside `OR` on every card.
4. On `Sacko Tracker`, verify the 3-column SVG bracket lines align with box midpoints and scroll cleanly on mobile viewports.
5. Run `git status` to ensure `league-456352/`, `yahoo-78992/`, and any credentials remain untracked before committing and pushing to `origin main`.

---

## 5. Deployment

Pushing to `main` on `splemoine8/playoff-hunter` automatically deploys the root app to both:
- **Cloudflare Workers**: `https://playoff-hunter.scott-348.workers.dev/`
- **GitHub Pages**: `https://splemoine8.github.io/playoff-hunter/`

No build step is needed; the root static files are served directly.
