# ESPN Playoff Hunter — Week 14 Clinch Scenarios

A zero-backend, Sleeper-style **Week 14 Clinch Scenarios** web app built for ESPN Fantasy Football leagues (pre-configured for **BeertasticExtraordinaryBoltBros**, League ID `385446`).

## Features
- **Live ESPN Data**: Fetches real-time standings, records, streaks, total points, and Week 14 live/projected matchup scores directly from ESPN's Fantasy API in the browser — no server or API key required.
- **Sleeper-Style Clinch Scenarios**: Computes exact minimal sufficient clinch paths (`Win`, rival losses, and Total Points For tiebreaker margins) for both **Playoff Berth** and **1st-Round Bye**.
- **Show Matchups Toggle**: Expand or collapse each team's relevant Week 14 matchups with live/projected scores and win-probability bars.
- **Your Team Highlight & Shareable Links**: Pick your team to pin and highlight it at the top (`?team=ID`), or click the gear icon to load any other public ESPN league (`?leagueId=...&season=...`).

## Host for Free (Under 1 Minute)

Because this is a pure static site (`index.html`, `styles.css`, `solver.js`, `app.js`), you can host it for free anywhere:

### Option 1: Netlify Drop (Fastest — 15 seconds, no account required to try)
1. Go to [https://app.netlify.com/drop](https://app.netlify.com/drop).
2. Drag and drop this entire `playoff-hunter` folder onto the page.
3. Share the generated HTTPS link with your league mates!

### Option 2: GitHub Pages (Best for a permanent custom link)
1. Create a new public GitHub repository (e.g., `playoff-hunter`).
2. Push these 4 files (`index.html`, `styles.css`, `solver.js`, `app.js`) to the `main` branch.
3. Go to **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/ (root)`)**.
4. Your app will be live at `https://<your-username>.github.io/playoff-hunter/`.

### Option 3: Cloudflare Pages or Vercel
- Connect the GitHub repo (or upload the folder directly in Cloudflare Pages) with **no build command** and output directory `.` (root).

## Run Locally
```bash
python3 -m http.server 8765
```
Then open `http://localhost:8765` in your browser.
