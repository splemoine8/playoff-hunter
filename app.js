/**
 * ESPN Playoff Hunter — Sleeper-style Week 14 Clinch Scenarios
 * Zero-backend static web app fetching live ESPN Fantasy Football API data.
 */

(() => {
  const DEFAULT_LEAGUE_ID = "385446";
  const DEFAULT_SEASON = new Date().getFullYear();

  const AVATAR_COLORS = [
    "#0ea5e9",
    "#8b5cf6",
    "#10b981",
    "#f59e0b",
    "#ec4899",
    "#6366f1",
    "#14b8a6",
    "#f97316",
    "#3b82f6",
    "#a855f7",
  ];

  // App state
  const state = {
    leagueId: DEFAULT_LEAGUE_ID,
    season: DEFAULT_SEASON,
    myTeamId: null,
    showMatchups: true,
    mode: "playoff", // "playoff" | "bye" | "sacko"
    leagueData: null,
    loading: false,
  };

  // DOM refs
  const els = {
    refreshBtn: document.getElementById("refreshBtn"),
    shareBtn: document.getElementById("shareBtn"),
    settingsBtn: document.getElementById("settingsBtn"),
    leagueSubtitle: document.getElementById("leagueSubtitle"),
    weekTitle: document.getElementById("weekTitle"),
    liveBadge: document.getElementById("liveBadge"),
    matchupsToggle: document.getElementById("matchupsToggle"),
    toolbarRow: document.getElementById("toolbarRow"),
    modeTabs: document.getElementById("modeTabs"),
    byeTabBtn: document.getElementById("byeTabBtn"),
    myTeamSelect: document.getElementById("myTeamSelect"),
    clinchedBanner: document.getElementById("clinchedBanner"),
    mainContent: document.getElementById("mainContent"),
    lastUpdated: document.getElementById("lastUpdated"),
    settingsModal: document.getElementById("settingsModal"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    cancelModalBtn: document.getElementById("cancelModalBtn"),
    settingsForm: document.getElementById("settingsForm"),
    leagueIdInput: document.getElementById("leagueIdInput"),
    seasonInput: document.getElementById("seasonInput"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getInitials(name) {
    const words = String(name || "?")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function getAvatarColor(teamId) {
    return AVATAR_COLORS[Math.abs(Number(teamId) || 0) % AVATAR_COLORS.length];
  }

  function renderAvatar(team, sizeClass = "avatar") {
    const fallbackClass =
      sizeClass === "avatar" ? "avatar-fallback" : "matchup-avatar-fallback";
    const initials = escapeHtml(getInitials(team.name));
    const bg = getAvatarColor(team.id);

    // Only load HTTPS logos to avoid mixed-content / broken legacy HTTP links
    const logoUrl =
      team.logo && team.logo.startsWith("https://") ? team.logo : "";

    if (!logoUrl) {
      return `<div class="${fallbackClass}" style="background:${bg}">${initials}</div>`;
    }

    return `
      <img
        class="${sizeClass}"
        src="${escapeHtml(logoUrl)}"
        alt="${escapeHtml(team.name)}"
        loading="lazy"
        onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';"
      /><div class="${fallbackClass}" style="background:${bg};display:none;">${initials}</div>
    `;
  }

  function formatRecord(team) {
    const base =
      team.ties > 0
        ? `${team.wins}-${team.losses}-${team.ties}`
        : `${team.wins}-${team.losses}`;
    let streakHtml = "";
    if (team.streakLength > 0 && team.streakType) {
      const isWin = team.streakType === "WIN";
      const cls = isWin ? "streak-win" : "streak-loss";
      const arrow = isWin ? "▲" : "▼";
      const letter = isWin ? "W" : "L";
      streakHtml = `<span>·</span><span class="${cls}">${arrow} ${team.streakLength}${letter}</span>`;
    }
    return `
      <span>${base}</span>
      ${streakHtml}
      <span>·</span>
      <span class="pf-chip">${team.pf.toFixed(2)} PF</span>
    `;
  }

  function formatCondition(cond, targetWeek) {
    switch (cond.type) {
      case "self_win":
        return `<span class="cond-win">Win</span>`;
      case "self_loss":
        return `<span>Loss</span>`;
      case "lose_by_less":
        return `<span>Lose by less than <span class="cond-num">${cond.margin.toFixed(2)}</span></span>`;
      case "win_by":
        return `<span class="cond-win">Win</span> <span>by <span class="cond-num">${cond.margin.toFixed(2)}+</span></span>`;
      case "rival_loss":
        return `<span class="cond-team">${escapeHtml(cond.teamName)}</span> <span>loss</span>`;
      case "stay_ahead":
        return `<span>Stay ahead of <span class="cond-team">${escapeHtml(cond.teamName)}</span> in total points (lead: <span class="cond-num">${cond.lead.toFixed(2)}</span>)</span>`;
      case "outscore":
        return `<span>Outscore <span class="cond-team">${escapeHtml(cond.teamName)}</span> by <span class="cond-num">${cond.needed.toFixed(2)}+</span> in Week ${targetWeek}</span>`;
      default:
        return "";
    }
  }

  function renderMatchupBox(matchup, focusTeamId, teamsById) {
    // Put focusTeamId on the left when it's their own matchup (matches Sleeper UI)
    const flip = matchup.away.teamId === focusTeamId;
    const leftSide = flip ? matchup.away : matchup.home;
    const rightSide = flip ? matchup.home : matchup.away;
    const leftKey = flip ? "away" : "home";
    const rightKey = flip ? "home" : "away";

    const leftTeam = teamsById[leftSide.teamId];
    const rightTeam = teamsById[rightSide.teamId];

    const leftProb = ClinchSolver.computeWinProb(matchup, leftKey);
    const rightProb = 100 - leftProb;

    const leftFav = leftProb >= 50 ? "fav" : "dog";
    const rightFav = rightProb >= 50 ? "fav" : "dog";

    const leftLiveStr =
      leftSide.live > 0 || matchup.winner !== "UNDECIDED"
        ? leftSide.live.toFixed(2)
        : "-";
    const rightLiveStr =
      rightSide.live > 0 || matchup.winner !== "UNDECIDED"
        ? rightSide.live.toFixed(2)
        : "-";

    const leftProjStr =
      leftSide.projected > 0 ? leftSide.projected.toFixed(2) : "0.00";
    const rightProjStr =
      rightSide.projected > 0 ? rightSide.projected.toFixed(2) : "0.00";

    return `
      <div class="matchup-box">
        <div class="matchup-top">
          <div class="matchup-side left">
            ${renderAvatar(leftTeam, "matchup-avatar")}
            <div class="matchup-bar-col">
              <div class="matchup-stats-line">
                <span class="win-pct ${leftFav}">${leftProb}% WIN</span>
                <div class="score-stack">
                  <span class="score-live">${leftLiveStr}</span>
                  <span class="score-proj">${leftProjStr}</span>
                </div>
              </div>
              <div class="prob-track">
                <div class="prob-fill ${leftFav}" style="width:${leftProb}%"></div>
              </div>
            </div>
          </div>

          <span class="vs-pill">VS</span>

          <div class="matchup-side right">
            ${renderAvatar(rightTeam, "matchup-avatar")}
            <div class="matchup-bar-col">
              <div class="matchup-stats-line">
                <span class="win-pct ${rightFav}">${rightProb}% WIN</span>
                <div class="score-stack">
                  <span class="score-live">${rightLiveStr}</span>
                  <span class="score-proj">${rightProjStr}</span>
                </div>
              </div>
              <div class="prob-track">
                <div class="prob-fill ${rightFav}" style="width:${rightProb}%"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="matchup-names">
          <span class="matchup-name-left">${escapeHtml(leftTeam.name)}</span>
          <span class="matchup-name-right">${escapeHtml(rightTeam.name)}</span>
        </div>
      </div>
    `;
  }

  function getProbColorStyle(prob) {
    const p = Math.max(0, Math.min(1, Number.isFinite(prob) ? prob : 0));
    const stops = [
      { p: 0.0, h: 2, s: 86, l: 67 },    // Crimson red (lowest)
      { p: 0.25, h: 26, s: 90, l: 62 },  // Orange
      { p: 0.5, h: 45, s: 94, l: 58 },   // Gold / Amber
      { p: 0.75, h: 112, s: 68, l: 58 }, // Bright green
      { p: 1.0, h: 152, s: 72, l: 54 },  // Emerald green (highest)
    ];

    let lo = stops[0];
    let hi = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (p >= stops[i].p && p <= stops[i + 1].p) {
        lo = stops[i];
        hi = stops[i + 1];
        break;
      }
    }

    const t = hi.p === lo.p ? 0 : (p - lo.p) / (hi.p - lo.p);
    const h = Math.round(lo.h + (hi.h - lo.h) * t);
    const s = Math.round(lo.s + (hi.s - lo.s) * t);
    const l = Math.round(lo.l + (hi.l - lo.l) * t);

    return `color: hsl(${h}, ${s}%, ${l}%); background: hsla(${h}, ${s}%, 52%, 0.14); border-color: hsla(${h}, ${s}%, 52%, 0.34);`;
  }

  function formatScenarioProb(prob) {
    if (typeof prob !== "number" || Number.isNaN(prob)) {
      return { label: "—", style: "" };
    }
    const pct = prob * 100;
    let label;
    if (prob <= 0) label = "0%";
    else if (prob >= 1) label = "100%";
    else if (pct < 1) label = "<1%";
    else if (pct > 99) label = ">99%";
    else label = `${Math.round(pct)}%`;

    return { label, style: getProbColorStyle(prob) };
  }

  function renderTeamCard(team, result, data, customGoalLabel = null) {
    const isMyTeam = String(state.myTeamId) === String(team.id);
    const goalLabel =
      customGoalLabel ||
      (state.mode === "bye"
        ? "Clinches a 1st-round bye with"
        : "Clinches a playoff berth with");

    const rowsHtml = result.clauses
      .map((clause, idx) => {
        const isLast = idx === result.clauses.length - 1;
        const textHtml = clause.conditions
          .map((c) => formatCondition(c, data.targetWeek))
          .join(`<span class="cond-plus">+</span>`);
        const { label: probLabel, style: probStyle } = formatScenarioProb(clause.prob);

        return `
          <div class="scenario-row">
            <div class="scenario-text">${textHtml}</div>
            <div class="scenario-meta">
              <span class="scenario-prob" style="${probStyle}" title="Projected probability for this scenario">${probLabel}</span>
              <span class="or-label${isLast ? " is-empty" : ""}">${!isLast ? "OR" : ""}</span>
            </div>
          </div>
        `;
      })
      .join("");

    let matchupsHtml = "";
    if (state.showMatchups && result.relevantMatchupIds.length > 0) {
      const boxes = result.relevantMatchupIds
        .map((mid) => data.matchupsById[mid])
        .filter(Boolean)
        .map((m) => renderMatchupBox(m, team.id, data.teamsById))
        .join("");

      matchupsHtml = `<div class="matchups-section">${boxes}</div>`;
    }

    const badgeOrBtn = isMyTeam
      ? `<span class="your-team-badge">YOUR TEAM</span>`
      : `<button class="pin-team-btn" data-pin-team="${team.id}" type="button">Set as mine</button>`;

    return `
      <article class="team-card ${isMyTeam ? "is-my-team" : ""}">
        <div class="card-header">
          <div class="team-identity">
            ${renderAvatar(team, "avatar")}
            <div class="team-meta">
              <div class="team-name">${escapeHtml(team.name)}</div>
              <div class="team-record-row">${formatRecord(team)}</div>
            </div>
          </div>
          ${badgeOrBtn}
        </div>

        <div class="clinch-heading">
          <span class="clinch-icon" aria-hidden="true">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          <span>${goalLabel}</span>
        </div>

        <div class="scenarios-list">
          ${rowsHtml}
        </div>

        ${matchupsHtml}
      </article>
    `;
  }

  function renderCompactCard(team, statusType, customPillText = null) {
    const isMyTeam = String(state.myTeamId) === String(team.id);
    const pillText =
      customPillText || (statusType === "clinched" ? "Clinched" : "Eliminated");
    return `
      <div class="compact-card ${statusType} ${isMyTeam ? "is-my-team" : ""}">
        <div class="team-identity">
          ${renderAvatar(team, "matchup-avatar")}
          <div class="team-meta">
            <div class="team-name" style="font-size:13.5px;">${escapeHtml(team.name)}</div>
            <div class="team-record-row" style="font-size:11.5px;">${formatRecord(team)}</div>
          </div>
        </div>
        <span class="status-pill ${statusType}">${pillText}</span>
      </div>
    `;
  }

  function renderSackoBracket(sortedTeams, data) {
    const startIdx = data.playoffTeamCount;
    const loserTeams = sortedTeams.slice(startIdx, startIdx + 6);
    if (loserTeams.length < 6) {
      return "";
    }

    const [s7, s8, s9, s10, s11, s12] = loserTeams;
    const seedNum = (offset) => startIdx + offset + 1;
    const rec = (t) =>
      t.ties > 0 ? `${t.wins}-${t.losses}-${t.ties}` : `${t.wins}-${t.losses}`;

    const teamSlot = (team, seed, danger = false) => {
      const isMine = String(state.myTeamId) === String(team.id);
      return `
        <div class="b-slot ${isMine ? "is-my-team" : ""}">
          <div class="b-team-stack">
            <div class="b-avatar-row">
              <div class="b-avatar-wrap">
                ${renderAvatar(team, "matchup-avatar")}
                <span class="b-seed-dot ${danger ? "danger" : ""}">${seed}</span>
              </div>
              <span class="b-team-rec">${rec(team)}</span>
            </div>
            <div class="b-team-name" title="${escapeHtml(team.name)}">${escapeHtml(team.name)}</div>
          </div>
        </div>
      `;
    };

    const byeSlot = () => `
      <div class="b-slot is-bye">
        <span class="b-bye-label">BYE</span>
      </div>
    `;

    const tbdSlot = (subLabel) => `
      <div class="b-slot">
        <div class="b-tbd-circle" aria-hidden="true"></div>
        <div class="b-tbd-text">
          <div class="b-tbd-main">TBD</div>
          <div class="b-tbd-sub">${escapeHtml(subLabel)}</div>
        </div>
      </div>
    `;

    const w15 = data.regularSeasonWeeks + 1;
    const w16 = data.regularSeasonWeeks + 2;
    const w17 = data.regularSeasonWeeks + 3;

    return `
      <section class="sacko-bracket-card">
        <div class="sacko-bracket-header">
          <h3 class="sacko-bracket-title">Projected Losers Bracket (Seeds #${seedNum(0)}–#${seedNum(5)})</h3>
        </div>
        <div class="sacko-bracket-sub">
          Losers advance right toward the Sacko Bowl. Seeds #${seedNum(4)} &amp; #${seedNum(5)} get 1st-round byes into the Semis.
        </div>

        <div class="bracket-scroll">
          <div class="bracket-stage">
            <div class="bracket-headers">
              <div class="bracket-col-head">Round 1 <span>(Wk ${w15})</span></div>
              <div></div>
              <div class="bracket-col-head">Sacko Semis <span>(Wk ${w16})</span></div>
              <div></div>
              <div class="bracket-col-head">Sacko Bowl <span>(Wk ${w17})</span></div>
            </div>

            <div class="bracket-canvas">
              <!-- Orthogonal Rounded Bracket Connectors -->
              <svg class="bracket-lines" viewBox="0 0 688 530" aria-hidden="true">
                <g stroke="#3d4554" stroke-width="2" fill="none" stroke-linecap="round">
                  <!-- R1 Top Pair -> Semi 1 -->
                  <path d="M 200 59 H 214 Q 222 59 222 67 V 125" />
                  <path d="M 200 191 H 214 Q 222 191 222 183 V 125" />
                  <path d="M 222 125 H 244" />

                  <!-- R1 Bottom Pair -> Semi 2 -->
                  <path d="M 200 337 H 214 Q 222 337 222 345 V 403" />
                  <path d="M 200 469 H 214 Q 222 469 222 461 V 403" />
                  <path d="M 222 403 H 244" />

                  <!-- Semis -> Sacko Bowl -->
                  <path d="M 444 125 H 458 Q 466 125 466 133 V 264" />
                  <path d="M 444 403 H 458 Q 466 403 466 395 V 264" />
                  <path d="M 466 264 H 488" />
                </g>
              </svg>

              <!-- Round 1 (Week 15) -->
              <div class="b-match" style="left:0; top:0;">
                ${teamSlot(s12, seedNum(5), true)}
                ${byeSlot()}
              </div>

              <div class="b-match" style="left:0; top:132px;">
                ${teamSlot(s9, seedNum(2))}
                ${teamSlot(s8, seedNum(1))}
              </div>

              <div class="b-match" style="left:0; top:278px;">
                ${teamSlot(s11, seedNum(4), true)}
                ${byeSlot()}
              </div>

              <div class="b-match" style="left:0; top:410px;">
                ${teamSlot(s7, seedNum(0))}
                ${teamSlot(s10, seedNum(3))}
              </div>

              <!-- Round 2: Sacko Semis (Week 16) -->
              <div class="b-match" style="left:244px; top:66px;">
                ${teamSlot(s12, seedNum(5), true)}
                ${tbdSlot("Loser Rd 1")}
              </div>

              <div class="b-match" style="left:244px; top:344px;">
                ${teamSlot(s11, seedNum(4), true)}
                ${tbdSlot("Loser Rd 1")}
              </div>

              <!-- Round 3: Sacko Bowl (Week 17) -->
              <div class="b-match sacko-bowl" style="left:488px; top:205px;">
                ${tbdSlot("Loser Rd 2")}
                ${tbdSlot("Loser Rd 2")}
              </div>

              <div class="b-crown-tag" style="left:488px; top:336px;">
                <div class="sacko-crown-label">🎭 Overall Loser</div>
                <div class="sacko-crown-text">The Phantom of the Sacko</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderSackoView(sortedTeams, data) {
    const totalTeams = sortedTeams.length;
    const safeFromByeK = Math.max(1, totalTeams - 2);

    // Check selected team status for the thin banner
    els.clinchedBanner.classList.remove("danger-banner");
    if (state.myTeamId && data.teamsById[state.myTeamId]) {
      const myTeam = data.teamsById[state.myTeamId];
      const playoffRes = ClinchSolver.solveForTeam(
        myTeam.id,
        data.playoffTeamCount,
        data.teamsById,
        data.matchups
      );
      const recStr =
        myTeam.ties > 0
          ? `${myTeam.wins}-${myTeam.losses}-${myTeam.ties}`
          : `${myTeam.wins}-${myTeam.losses}`;

      if (playoffRes.status === "CLINCHED") {
        els.clinchedBanner.innerHTML = `
          <div class="clinched-banner-left">
            <span class="clinch-icon" aria-hidden="true">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
            <span><span class="clinched-banner-team">${escapeHtml(myTeam.name)}</span> (${recStr}) clinched the playoffs and is SAFE from the Sacko!</span>
          </div>
          <span class="status-pill clinched">Safe</span>
        `;
        els.clinchedBanner.classList.remove("hidden");
      } else if (playoffRes.status === "ELIMINATED") {
        els.clinchedBanner.classList.add("danger-banner");
        els.clinchedBanner.innerHTML = `
          <div class="clinched-banner-left">
            <span class="clinch-icon danger" aria-hidden="true">!</span>
            <span><span class="clinched-banner-team">${escapeHtml(myTeam.name)}</span> (${recStr}) is locked into the Sacko Losers Bracket.</span>
          </div>
          <span class="status-pill danger">In Danger</span>
        `;
        els.clinchedBanner.classList.remove("hidden");
      } else {
        els.clinchedBanner.classList.add("hidden");
        els.clinchedBanner.innerHTML = "";
      }
    } else {
      els.clinchedBanner.classList.add("hidden");
      els.clinchedBanner.innerHTML = "";
    }

    // 1. Punishment Callout Box
    let html = `
      <section class="punishment-callout" aria-label="Sacko Punishment">
        <div class="punishment-header">
          <div class="punishment-title-wrap">
            <span class="punishment-icon" aria-hidden="true">🎭</span>
            <h3 class="punishment-title">The Phantom of the Sacko</h3>
          </div>
          <span class="punishment-pill">Loser Bracket Punishment</span>
        </div>
        <p class="punishment-body">
          Try out for a musical theater production dressed in the full outfit of one of the main characters, including makeup if appropriate. You must put in full effort, memorize the song or songs, and post it on Instagram. The audition must be at a location we can attend, and someone needs to film it. If you make it into the production, actually performing in the musical is optional.
        </p>
      </section>
    `;

    // 2. Projected Losers Bracket (Seeds 7-12)
    html += renderSackoBracket(sortedTeams, data);

    // 3. Week 14 Scenarios to Avoid the #11/#12 Sacko Bye
    const avoidingByeContenders = [];
    const lockedIntoSackoBye = [];

    for (const team of sortedTeams) {
      const res = ClinchSolver.solveForTeam(
        team.id,
        safeFromByeK,
        data.teamsById,
        data.matchups
      );
      if (res.status === "CONTENDING") {
        avoidingByeContenders.push({ team, res });
      } else if (res.status === "ELIMINATED") {
        lockedIntoSackoBye.push({ team, res });
      }
    }

    avoidingByeContenders.sort((a, b) => {
      const aMine = String(a.team.id) === String(state.myTeamId) ? 0 : 1;
      const bMine = String(b.team.id) === String(state.myTeamId) ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      if (b.team.wins !== a.team.wins) return b.team.wins - a.team.wins;
      return b.team.pf - a.team.pf;
    });

    if (avoidingByeContenders.length > 0 || lockedIntoSackoBye.length > 0) {
      html += `
        <div class="sacko-section-heading">
          <h3 class="sacko-section-title">Week ${data.targetWeek}: Avoid the #${totalTeams - 1}/#${totalTeams} Sacko Bye</h3>
          <span class="sacko-section-hint">Finish Top ${safeFromByeK} to play Round 1</span>
        </div>
      `;
    }

    if (avoidingByeContenders.length > 0) {
      html += `<div class="cards-stack">`;
      html += avoidingByeContenders
        .map(({ team, res }) =>
          renderTeamCard(
            team,
            res,
            data,
            `Avoids a #${totalTeams - 1}/#${totalTeams} Sacko 1st-round bye with`
          )
        )
        .join("");
      html += `</div>`;
    }

    if (lockedIntoSackoBye.length > 0) {
      html += `
        <section class="status-section">
          <h3 class="status-section-title">Locked Into Sacko 1st-Round Bye (${lockedIntoSackoBye.length})</h3>
          <div class="compact-grid">
            ${lockedIntoSackoBye
              .map(({ team }) => renderCompactCard(team, "danger", "Sacko Bye"))
              .join("")}
          </div>
        </section>
      `;
    }

    // 4. Safe Teams (Already Clinched Playoffs)
    const safeTeams = sortedTeams.filter((team) => {
      const r = ClinchSolver.solveForTeam(
        team.id,
        data.playoffTeamCount,
        data.teamsById,
        data.matchups
      );
      return r.status === "CLINCHED";
    });

    if (safeTeams.length > 0) {
      html += `
        <section class="status-section">
          <h3 class="status-section-title">Safe from the Sacko — Clinched Playoffs (${safeTeams.length})</h3>
          <div class="compact-grid">
            ${safeTeams
              .map((team) => renderCompactCard(team, "clinched", "Safe"))
              .join("")}
          </div>
        </section>
      `;
    }

    els.mainContent.innerHTML = html;

    // Bind "Set as mine" buttons
    els.mainContent.querySelectorAll("[data-pin-team]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setMyTeam(btn.dataset.pinTeam);
      });
    });
  }

  function renderApp() {
    const data = state.leagueData;
    if (!data) return;

    const byeCount = ClinchSolver.getByeCount(data.playoffTeamCount);
    els.byeTabBtn.style.display = byeCount > 0 ? "inline-block" : "none";
    if (state.mode === "bye" && byeCount === 0) {
      state.mode = "playoff";
    }

    // Update tab active states
    els.modeTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    // Update header & controls
    els.leagueSubtitle.textContent = `${data.leagueName} · ${data.playoffTeamCount} Playoff Spots`;
    els.weekTitle.textContent = `Week ${data.targetWeek}`;
    els.liveBadge.style.display = "inline-flex";
    els.toolbarRow.style.display = "flex";
    els.matchupsToggle.setAttribute("aria-checked", String(state.showMatchups));

    const sortedTeams = Object.values(data.teamsById).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.pf - a.pf;
    });

    if (state.mode === "sacko") {
      renderSackoView(sortedTeams, data);
      return;
    }

    els.clinchedBanner.classList.remove("danger-banner");
    const targetK = state.mode === "bye" ? byeCount : data.playoffTeamCount;

    const clinched = [];
    const contending = [];
    const eliminated = [];

    for (const team of sortedTeams) {
      const res = ClinchSolver.solveForTeam(
        team.id,
        targetK,
        data.teamsById,
        data.matchups
      );
      if (res.status === "CLINCHED") clinched.push({ team, res });
      else if (res.status === "CONTENDING") contending.push({ team, res });
      else eliminated.push({ team, res });
    }

    // Show thin banner below tabs if selected team has already clinched
    const myClinchedEntry = clinched.find(
      ({ team }) => String(team.id) === String(state.myTeamId)
    );
    if (myClinchedEntry) {
      const t = myClinchedEntry.team;
      const recStr =
        t.ties > 0
          ? `${t.wins}-${t.losses}-${t.ties}`
          : `${t.wins}-${t.losses}`;
      const prizeText =
        state.mode === "bye" ? "a 1st-round bye" : "a playoff berth";

      let rightActionHtml = `<span class="status-pill clinched">Clinched</span>`;
      if (state.mode === "playoff" && byeCount > 0) {
        const byeRes = ClinchSolver.solveForTeam(
          t.id,
          byeCount,
          data.teamsById,
          data.matchups
        );
        if (byeRes.status === "CONTENDING") {
          rightActionHtml = `<button id="jumpToByeBtn" class="clinched-banner-action" type="button">View 1st-Round Bye scenarios →</button>`;
        }
      }

      els.clinchedBanner.innerHTML = `
        <div class="clinched-banner-left">
          <span class="clinch-icon" aria-hidden="true">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          <span><span class="clinched-banner-team">${escapeHtml(t.name)}</span> (${recStr}) has already clinched ${prizeText}.</span>
        </div>
        ${rightActionHtml}
      `;
      els.clinchedBanner.classList.remove("hidden");

      document.getElementById("jumpToByeBtn")?.addEventListener("click", () => {
        state.mode = "bye";
        renderApp();
      });
    } else {
      els.clinchedBanner.classList.add("hidden");
      els.clinchedBanner.innerHTML = "";
    }

    // Move "YOUR TEAM" to top of contending list (just like Sleeper!)
    contending.sort((a, b) => {
      const aMine = String(a.team.id) === String(state.myTeamId) ? 0 : 1;
      const bMine = String(b.team.id) === String(state.myTeamId) ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      if (b.team.wins !== a.team.wins) return b.team.wins - a.team.wins;
      return b.team.pf - a.team.pf;
    });

    let html = "";

    if (contending.length > 0) {
      html += `<div class="cards-stack">`;
      html += contending
        .map(({ team, res }) => renderTeamCard(team, res, data))
        .join("");
      html += `</div>`;
    } else {
      html += `
        <div class="state-card">
          <div style="font-weight:700;color:#fff;margin-bottom:4px;">All spots are locked!</div>
          <div>No teams have remaining Week ${data.targetWeek} clinch scenarios for this category.</div>
        </div>
      `;
    }

    if (clinched.length > 0) {
      const label =
        state.mode === "bye"
          ? `Clinched 1st-Round Bye (${clinched.length})`
          : `Already Clinched Playoffs (${clinched.length})`;
      html += `
        <section class="status-section">
          <h3 class="status-section-title">${label}</h3>
          <div class="compact-grid">
            ${clinched.map(({ team }) => renderCompactCard(team, "clinched")).join("")}
          </div>
        </section>
      `;
    }

    if (eliminated.length > 0 && state.mode === "playoff") {
      html += `
        <section class="status-section">
          <h3 class="status-section-title">Eliminated from Contention (${eliminated.length})</h3>
          <div class="compact-grid">
            ${eliminated.map(({ team }) => renderCompactCard(team, "eliminated")).join("")}
          </div>
        </section>
      `;
    }

    els.mainContent.innerHTML = html;

    // Bind "Set as mine" buttons
    els.mainContent.querySelectorAll("[data-pin-team]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setMyTeam(btn.dataset.pinTeam);
      });
    });
  }

  function populateTeamSelect(teamsById) {
    const sorted = Object.values(teamsById).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    els.myTeamSelect.innerHTML =
      `<option value="">None</option>` +
      sorted
        .map(
          (t) =>
            `<option value="${t.id}" ${
              String(t.id) === String(state.myTeamId) ? "selected" : ""
            }>${escapeHtml(t.name)}</option>`
        )
        .join("");
  }

  function setMyTeam(teamId) {
    state.myTeamId = teamId || null;
    const key = `playoffHunter_myTeam_${state.leagueId}`;
    if (state.myTeamId) {
      localStorage.setItem(key, String(state.myTeamId));
    } else {
      localStorage.removeItem(key);
    }
    els.myTeamSelect.value = state.myTeamId || "";
    syncUrlParams();
    renderApp();
  }

  function syncUrlParams() {
    const url = new URL(window.location.href);
    if (state.leagueId !== DEFAULT_LEAGUE_ID) {
      url.searchParams.set("leagueId", state.leagueId);
    } else {
      url.searchParams.delete("leagueId");
    }
    if (Number(state.season) !== DEFAULT_SEASON) {
      url.searchParams.set("season", state.season);
    } else {
      url.searchParams.delete("season");
    }
    if (state.myTeamId) {
      url.searchParams.set("team", state.myTeamId);
    } else {
      url.searchParams.delete("team");
    }
    if (state.mode !== "playoff") {
      url.searchParams.set("tab", state.mode);
    } else {
      url.searchParams.delete("tab");
    }
    window.history.replaceState({}, "", url.toString());
  }

  function parseEspnResponse(raw) {
    const settings = raw.settings || {};
    const schedSettings = settings.scheduleSettings || {};
    const playoffTeamCount = schedSettings.playoffTeamCount || 6;
    const regularSeasonWeeks = schedSettings.matchupPeriodCount || 14;
    const currentWeek = raw.status?.currentMatchupPeriod || regularSeasonWeeks;
    const targetWeek = Math.min(currentWeek, regularSeasonWeeks);

    const teamsById = {};
    for (const t of raw.teams || []) {
      const rec = t.record?.overall || {};
      teamsById[t.id] = {
        id: t.id,
        name: t.name || `Team ${t.id}`,
        logo: t.logo || "",
        wins: rec.wins || 0,
        losses: rec.losses || 0,
        ties: rec.ties || 0,
        pf: Number(rec.pointsFor || 0),
        pa: Number(rec.pointsAgainst || 0),
        streakLength: rec.streakLength || 0,
        streakType: rec.streakType || "",
        playoffSeed: t.playoffSeed || 99,
      };
    }

    const matchups = [];
    const matchupsById = {};
    for (const m of raw.schedule || []) {
      if (m.matchupPeriodId !== targetWeek) continue;
      if (!m.home || !m.away) continue;

      const parsed = {
        id: m.id,
        winner: m.winner || "UNDECIDED",
        home: {
          teamId: m.home.teamId,
          live: Number(m.home.totalPointsLive ?? m.home.totalPoints ?? 0),
          projected: Number(m.home.totalProjectedPointsLive ?? 0),
        },
        away: {
          teamId: m.away.teamId,
          live: Number(m.away.totalPointsLive ?? m.away.totalPoints ?? 0),
          projected: Number(m.away.totalProjectedPointsLive ?? 0),
        },
      };
      matchups.push(parsed);
      matchupsById[parsed.id] = parsed;
    }

    return {
      leagueName: settings.name || `ESPN League ${state.leagueId}`,
      playoffTeamCount,
      regularSeasonWeeks,
      targetWeek,
      teamsById,
      matchups,
      matchupsById,
    };
  }

  async function loadLeague() {
    if (state.loading) return;
    state.loading = true;
    els.refreshBtn.classList.add("spinning");

    if (!state.leagueData) {
      els.mainContent.innerHTML = `
        <div class="state-card">
          <div class="spinner"></div>
          <div>Fetching live standings &amp; Week 14 matchups for League ${escapeHtml(state.leagueId)}…</div>
        </div>
      `;
    }

    const apiUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${encodeURIComponent(
      state.season
    )}/segments/0/leagues/${encodeURIComponent(
      state.leagueId
    )}?view=mSettings&view=mTeam&view=mMatchup&view=mMatchupScore&view=mStandings`;

    try {
      const resp = await fetch(apiUrl, { cache: "no-store" });
      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          throw new Error(
            "This ESPN league appears to be private. In ESPN League Settings → Basic Settings, set 'Make League Viewable to Public' to Yes."
          );
        }
        if (resp.status === 404) {
          throw new Error(
            `ESPN League ${state.leagueId} (${state.season}) was not found. Double-check the League ID and season year.`
          );
        }
        throw new Error(`ESPN API returned HTTP ${resp.status}.`);
      }

      const json = await resp.json();
      state.leagueData = parseEspnResponse(json);

      // Restore saved myTeamId for this league if not set by URL
      if (!state.myTeamId) {
        const saved = localStorage.getItem(
          `playoffHunter_myTeam_${state.leagueId}`
        );
        if (saved && state.leagueData.teamsById[saved]) {
          state.myTeamId = saved;
        }
      }

      populateTeamSelect(state.leagueData.teamsById);
      renderApp();

      const now = new Date();
      els.lastUpdated.textContent = `Updated ${now.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })} · League #${state.leagueId} (${state.season})`;
    } catch (err) {
      els.leagueSubtitle.textContent = `ESPN League ${state.leagueId}`;
      els.mainContent.innerHTML = `
        <div class="state-card">
          <div class="error-title">Could not load ESPN League</div>
          <div>${escapeHtml(err.message)}</div>
          <button id="retryBtn" class="primary-btn" type="button">Try Again</button>
        </div>
      `;
      document.getElementById("retryBtn")?.addEventListener("click", loadLeague);
    } finally {
      state.loading = false;
      els.refreshBtn.classList.remove("spinning");
    }
  }

  function openModal() {
    els.leagueIdInput.value = state.leagueId;
    els.seasonInput.value = state.season;
    els.settingsModal.classList.remove("hidden");
    els.leagueIdInput.focus();
  }

  function closeModal() {
    els.settingsModal.classList.add("hidden");
  }

  function init() {
    // Parse initial query params
    const params = new URLSearchParams(window.location.search);
    if (params.get("leagueId")) state.leagueId = params.get("leagueId").trim();
    if (params.get("season")) state.season = Number(params.get("season")) || DEFAULT_SEASON;
    if (params.get("team")) state.myTeamId = params.get("team").trim();
    const tabParam = params.get("tab");
    if (tabParam === "bye" || tabParam === "sacko" || tabParam === "playoff") {
      state.mode = tabParam;
    }

    // Events
    els.refreshBtn.addEventListener("click", loadLeague);

    els.matchupsToggle.addEventListener("click", () => {
      state.showMatchups = !state.showMatchups;
      els.matchupsToggle.setAttribute("aria-checked", String(state.showMatchups));
      renderApp();
    });

    els.modeTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".tab-btn");
      if (!btn) return;
      state.mode = btn.dataset.mode;
      syncUrlParams();
      renderApp();
    });

    els.myTeamSelect.addEventListener("change", (e) => {
      setMyTeam(e.target.value);
    });

    els.shareBtn.addEventListener("click", async () => {
      const shareUrl = window.location.href;
      try {
        await navigator.clipboard.writeText(shareUrl);
        const origHtml = els.shareBtn.innerHTML;
        els.shareBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>`;
        setTimeout(() => {
          els.shareBtn.innerHTML = origHtml;
        }, 1600);
      } catch {
        window.prompt("Copy this link to share with your league:", shareUrl);
      }
    });

    els.settingsBtn.addEventListener("click", openModal);
    els.closeModalBtn.addEventListener("click", closeModal);
    els.cancelModalBtn.addEventListener("click", closeModal);
    els.settingsModal.addEventListener("click", (e) => {
      if (e.target === els.settingsModal) closeModal();
    });

    els.settingsForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const newId = els.leagueIdInput.value.trim();
      const newSeason = Number(els.seasonInput.value) || DEFAULT_SEASON;
      if (!newId) return;
      state.leagueId = newId;
      state.season = newSeason;
      state.myTeamId = null;
      state.leagueData = null;
      syncUrlParams();
      closeModal();
      loadLeague();
    });

    loadLeague();
  }

  init();
})();
