# CLAUDE.md

@AGENTS.md

## Quick Guidance for Claude Code

This workspace contains two zero-build ESPN Fantasy Football Week 14 playoff scenario apps:
1. **Root (`/`)** — Public static app (default League `385446`, hosted on Cloudflare Workers at `https://playoff-hunter.scott-348.workers.dev/` and GitHub Pages).
2. **`league-456352/`** — Local-only private league app backed by `league-456352/server.py` (cookie proxy for `espn_s2` & `SWID`).

### Hard Rules
- **Read `AGENTS.md` first** for full architecture, solver invariants, bracket geometry, and file map.
- **No build tools or frameworks**: Keep the root app pure static HTML/CSS/JS (`index.html`, `styles.css`, `solver.js`, `app.js`).
- **Never commit secrets or `league-456352/`**: `league-456352/` is local-only for a private ESPN league. Never commit `espn_s2`, `SWID`, or `.env` files.
- **Preserve the visual identity**: Carbon charcoal + championship gold palette (no Sleeper navy/teal), crimson accents for Sacko danger/punishment, emerald for clinched/safe states.
- **Escape all ESPN strings**: Always use `escapeHtml()` when rendering league/team data into template literals.
- **Keep SVG bracket coordinates in sync**: In `renderSackoBracket()` (`app.js`), `.b-match` positions (`200×118px` boxes inside `688×530px` `.bracket-canvas`) are mathematically coupled to the `<svg class="bracket-lines">` paths.

### Common Commands
```bash
# Preview root public app locally
python3 -m http.server 8765

# Preview local-only private league 456352 app
python3 league-456352/server.py

# Check status before committing (confirm league-456352/ is not staged)
git status
```
