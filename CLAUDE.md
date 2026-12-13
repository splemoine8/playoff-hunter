# CLAUDE.md

@AGENTS.md

## Quick Guidance for Claude Code

This workspace contains three zero-build Fantasy Football regular-season finale playoff scenario apps sharing the same `solver.js`:
1. **Root (`/`)** — Public static ESPN app (default League `385446`, hosted on Cloudflare Workers at `https://playoff-hunter.scott-348.workers.dev/` and GitHub Pages).
2. **`league-456352/`** — Local-only private ESPN app backed by `league-456352/server.py` on port `8766` (cookie proxy for `espn_s2` & `SWID`).
3. **`yahoo-78992/`** — Local-only private Yahoo app backed by `yahoo-78992/server.py` on port `8767` (cookie proxy to `pub-api-ro.fantasysports.yahoo.com`).

### Hard Rules
- **Read `AGENTS.md` first** for full architecture, solver invariants, probability scaling, bracket geometry, and file map.
- **No build tools or frameworks**: Keep the root app pure static HTML/CSS/JS (`index.html`, `styles.css`, `solver.js`, `app.js`).
- **Never commit secrets, `league-456352/`, or `yahoo-78992/`**: Both private league folders are local-only and gitignored. Never commit `espn_s2`, `SWID`, Yahoo cookies, or `.env` files.
- **Keep `solver.js` in sync**: `solver.js` is pure, dependency-free, and shared across all three apps.
- **Preserve the visual identity**: Carbon charcoal + championship gold palette (no Sleeper navy/teal), continuous red-to-green scenario probability badges, crimson accents for Sacko danger/punishment, emerald for clinched/safe states.
- **Escape all API strings**: Always use `escapeHtml()` when rendering league/team data into template literals.
- **Keep SVG bracket coordinates in sync**: In `renderSackoBracket()` (`app.js`), `.b-match` positions (`200×118px` boxes inside `688×530px` `.bracket-canvas`) are mathematically coupled to the `<svg class="bracket-lines">` paths.

### Common Commands
```bash
# Preview root public ESPN app locally (port 8765)
python3 -m http.server 8765

# Preview local-only private ESPN League 456352 app (port 8766)
python3 league-456352/server.py

# Preview local-only private Yahoo League 78992 app (port 8767)
python3 yahoo-78992/server.py

# Check status before committing (confirm private folders are not staged)
git status
```
