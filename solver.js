/**
 * Sleeper-style Week 14 Clinch Scenario Solver
 * Computes exact minimal sufficient conditions (prime implicants) for a team
 * to finish in the top K spots in the final regular-season week under
 * Total Points Scored (PF) tiebreakers.
 */

const ClinchSolver = (() => {
  /**
   * Unrounded win probability (0..1) for Team A vs Team B based on projected/live scores.
   */
  function computeWinProbRaw(matchup, side) {
    const h = matchup.home;
    const a = matchup.away;

    if (matchup.winner === "HOME") return side === "home" ? 1 : 0;
    if (matchup.winner === "AWAY") return side === "away" ? 1 : 0;

    const hProj = h.projected > 0 ? h.projected : h.live;
    const aProj = a.projected > 0 ? a.projected : a.live;

    if (hProj === 0 && aProj === 0) return 0.5;

    const diff = side === "home" ? hProj - aProj : aProj - hProj;
    return 1 / (1 + Math.exp(-diff / 25));
  }

  /**
   * Compute win probability for Team A vs Team B based on projected/live scores.
   * Calibrated to match Sleeper's matchup probability bars.
   */
  function computeWinProb(matchup, side) {
    if (matchup.winner === "HOME") return side === "home" ? 100 : 0;
    if (matchup.winner === "AWAY") return side === "away" ? 100 : 0;

    const prob = computeWinProbRaw(matchup, side);
    const pct = Math.round(prob * 100);
    return Math.max(1, Math.min(99, pct));
  }

  /**
   * Helper to get a team's projected (or live) Week 14 score entry from matchups.
   */
  function getTeamMatchupSide(teamId, matchups) {
    for (const m of matchups) {
      if (m.home.teamId === teamId) return { matchup: m, entry: m.home };
      if (m.away.teamId === teamId) return { matchup: m, entry: m.away };
    }
    return null;
  }

  function getProjectedScore(entry) {
    if (!entry) return 0;
    return entry.projected > 0 ? entry.projected : entry.live;
  }

  /**
   * Estimate the probability (0..1) that a single prime-implicant clause occurs,
   * using the same logistic score-difference model (scale = 25) as computeWinProb.
   */
  function computeClauseProb(clause, targetId, tMatchupId, tOppId, teamsById, matchups) {
    const matchupsById = {};
    for (const m of matchups) matchupsById[String(m.id)] = m;

    const T = teamsById[targetId];
    const tSide = getTeamMatchupSide(targetId, matchups);
    const tProj = getProjectedScore(tSide ? tSide.entry : null);
    const tLive = tSide ? tSide.entry.live : 0;
    const tDecided = tSide ? tSide.matchup.winner !== "UNDECIDED" : false;

    let prob = 1;

    // 1. Matchup win/loss conditions (handling coupled target-vs-opponent PF bounds)
    for (const mid of Object.keys(clause.m)) {
      const m = matchupsById[String(mid)];
      if (!m) continue;
      const winnerId = clause.m[mid];

      if (
        tMatchupId !== null &&
        String(mid) === String(tMatchupId) &&
        tOppId !== null &&
        clause.pSet.has(tOppId)
      ) {
        const oppEntry = m.home.teamId === tOppId ? m.home : m.away;
        const oppProj = getProjectedScore(oppEntry);
        const oppLive = oppEntry.live;
        const mu = tProj - oppProj;

        if (winnerId === targetId) {
          // Win by needed+: D = targetScore - oppScore >= needed
          const needed = Math.max(0, teamsById[tOppId].pf - T.pf + 0.01);
          if (m.winner !== "UNDECIDED") {
            prob *= tLive - oppLive >= needed ? 1 : 0;
          } else {
            prob *= 1 / (1 + Math.exp(-(mu - needed) / 25));
          }
        } else {
          // Lose by less than lead: -lead < D < 0
          const lead = T.pf - teamsById[tOppId].pf;
          if (lead <= 0) {
            prob = 0;
          } else if (m.winner !== "UNDECIDED") {
            prob *= tLive < oppLive && oppLive - tLive < lead ? 1 : 0;
          } else {
            const cdf0 = 1 / (1 + Math.exp(-(0 - mu) / 25));
            const cdfNegLead = 1 / (1 + Math.exp(-(-lead - mu) / 25));
            prob *= Math.max(0, cdf0 - cdfNegLead);
          }
        }
      } else {
        const side = m.home.teamId === winnerId ? "home" : "away";
        prob *= computeWinProbRaw(m, side);
      }
    }

    // 2. Remaining points-for tiebreaker conditions against other teams
    for (const tid of clause.p) {
      if (
        tid === tOppId &&
        tMatchupId !== null &&
        String(tMatchupId) in clause.m
      ) {
        continue; // Already folded into target's matchup above
      }
      const rivalSide = getTeamMatchupSide(tid, matchups);
      const rivalProj = getProjectedScore(rivalSide ? rivalSide.entry : null);
      const rivalLive = rivalSide ? rivalSide.entry.live : 0;
      const rivalDecided = rivalSide
        ? rivalSide.matchup.winner !== "UNDECIDED"
        : false;

      const threshold = teamsById[tid].pf - T.pf; // Need targetScore - rivalScore > threshold
      if (tDecided && rivalDecided) {
        prob *= tLive - rivalLive > threshold ? 1 : 0;
      } else {
        const mu = tProj - rivalProj;
        prob *= 1 / (1 + Math.exp(-(mu - threshold) / 25));
      }
    }

    return Math.max(0, Math.min(1, prob));
  }

  /**
   * Number of first-round byes for a single-elimination bracket of P playoff teams.
   * E.g. 6 teams -> 2 byes; 7 teams -> 1 bye; 4 or 8 teams -> 0 byes.
   */
  function getByeCount(playoffTeamCount) {
    if (playoffTeamCount <= 2) return 0;
    let pow2 = 1;
    while (pow2 < playoffTeamCount) pow2 *= 2;
    return pow2 - playoffTeamCount;
  }

  /**
   * Generate all k-element combinations from an array.
   */
  function combinations(arr, k) {
    const results = [];
    if (k === 0) return [[]];
    if (k > arr.length) return [];
    function helper(start, current) {
      if (current.length === k) {
        results.push(current.slice());
        return;
      }
      for (let i = start; i <= arr.length - (k - current.length); i++) {
        current.push(arr[i]);
        helper(i + 1, current);
        current.pop();
      }
    }
    helper(0, []);
    return results;
  }

  /**
   * Encode a clause { matchups: Map<matchupId, winnerId>, points: Set<teamId> }
   * into a deterministic string key for deduplication.
   */
  function clauseKey(mObj, pArr) {
    const mPart = Object.keys(mObj)
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => `${k}:${mObj[k]}`)
      .join(",");
    const pPart = pArr
      .slice()
      .sort((a, b) => a - b)
      .join(",");
    return `${mPart}|${pPart}`;
  }

  /**
   * Does clause c1 subsume clause c2? (c1 is at least as general as c2)
   */
  function subsumes(c1, c2) {
    for (const k of Object.keys(c1.m)) {
      if (c2.m[k] !== c1.m[k]) return false;
    }
    for (const tid of c1.p) {
      if (!c2.pSet.has(tid)) return false;
    }
    return true;
  }

  function makeClause(mObj, pArr) {
    const uniqueP = Array.from(new Set(pArr)).sort((a, b) => a - b);
    return {
      m: mObj,
      p: uniqueP,
      pSet: new Set(uniqueP),
      key: clauseKey(mObj, uniqueP),
    };
  }

  function pruneClauses(clauseMap) {
    const list = Array.from(clauseMap.values()).sort((a, b) => {
      const lenA = Object.keys(a.m).length + a.p.length;
      const lenB = Object.keys(b.m).length + b.p.length;
      if (lenA !== lenB) return lenA - lenB;
      return a.p.length - b.p.length;
    });

    const kept = [];
    for (const c of list) {
      let isSubsumed = false;
      for (const k of kept) {
        if (subsumes(k, c)) {
          isSubsumed = true;
          break;
        }
      }
      if (!isSubsumed) kept.push(c);
    }

    const out = new Map();
    for (const c of kept) out.set(c.key, c);
    return out;
  }

  /**
   * Solve minimal clinch scenarios for `targetId` to finish in top `K`.
   * Returns { status: 'CLINCHED' | 'CONTENDING' | 'ELIMINATED', clauses, relevantMatchupIds }
   */
  function solveForTeam(targetId, K, teamsById, matchups) {
    if (K <= 0) {
      return { status: "ELIMINATED", clauses: [], relevantMatchupIds: [] };
    }

    const T = teamsById[targetId];
    const allTeamIds = Object.keys(teamsById).map(Number);

    // Find T's matchup
    let tMatchupId = null;
    let tOppId = null;
    for (const m of matchups) {
      if (m.home.teamId === targetId) {
        tMatchupId = m.id;
        tOppId = m.away.teamId;
      } else if (m.away.teamId === targetId) {
        tMatchupId = m.id;
        tOppId = m.home.teamId;
      }
    }

    // Classify other teams
    const guarAhead = [];
    const rivals = [];
    for (const tid of allTeamIds) {
      if (tid === targetId) continue;
      const tm = teamsById[tid];
      if (tm.wins > T.wins + 1) {
        guarAhead.push(tid);
      } else if (tm.wins + 1 >= T.wins) {
        rivals.push(tid);
      }
    }

    if (guarAhead.length >= K) {
      return { status: "ELIMINATED", clauses: [], relevantMatchupIds: [] };
    }
    if (guarAhead.length + rivals.length < K) {
      return { status: "CLINCHED", clauses: [], relevantMatchupIds: [] };
    }

    // Relevant matchups: any matchup involving T or a rival
    const relSet = new Set(rivals);
    relSet.add(targetId);
    const relMatchups = matchups.filter(
      (m) => relSet.has(m.home.teamId) || relSet.has(m.away.teamId)
    );

    const nM = relMatchups.length;
    const totalMasks = 1 << nM;
    let clauseMap = new Map();

    for (let mask = 0; mask < totalMasks; mask++) {
      const mAssign = {};
      const winsAfter = {};
      for (const tid of allTeamIds) winsAfter[tid] = teamsById[tid].wins;

      for (let i = 0; i < nM; i++) {
        const m = relMatchups[i];
        const winner = (mask >> i) & 1 ? m.home.teamId : m.away.teamId;
        mAssign[m.id] = winner;
        winsAfter[winner] += 1;
      }

      const wT = winsAfter[targetId];
      const ahead = [];
      const tied = [];
      for (const tid of rivals) {
        if (winsAfter[tid] > wT) ahead.push(tid);
        else if (winsAfter[tid] === wT) tied.push(tid);
      }

      if (guarAhead.length + ahead.length >= K) continue;

      const needToBeat = guarAhead.length + ahead.length + tied.length - (K - 1);
      if (needToBeat <= 0) {
        const c = makeClause(mAssign, []);
        clauseMap.set(c.key, c);
        continue;
      }

      // Check feasibility of beating each tied team in total points
      let autoBeat = 0;
      const possibleTied = [];
      const tWon = mAssign[tMatchupId] === targetId;

      for (const tid of tied) {
        if (tid === tOppId) {
          if (tWon && T.pf >= teamsById[tid].pf) {
            autoBeat += 1;
          } else if (!tWon && T.pf <= teamsById[tid].pf) {
            // Impossible to finish ahead in PF if losing to a team already ahead/tied in PF
          } else {
            possibleTied.push(tid);
          }
        } else {
          possibleTied.push(tid);
        }
      }

      const kRem = needToBeat - autoBeat;
      if (kRem <= 0) {
        const c = makeClause(mAssign, []);
        clauseMap.set(c.key, c);
      } else if (kRem <= possibleTied.length) {
        const combos = combinations(possibleTied, kRem);
        for (const combo of combos) {
          const c = makeClause(mAssign, combo);
          clauseMap.set(c.key, c);
        }
      }
    }

    if (clauseMap.size === 0) {
      return { status: "ELIMINATED", clauses: [], relevantMatchupIds: [] };
    }

    // Prime implicant minimization via resolution + subsumption
    clauseMap = pruneClauses(clauseMap);
    let changed = true;
    let safetyCounter = 0;

    while (changed && safetyCounter < 40) {
      changed = false;
      safetyCounter++;
      const list = Array.from(clauseMap.values());
      const nextMap = new Map(clauseMap);

      for (let i = 0; i < list.length; i++) {
        const c1 = list[i];
        const keys1 = Object.keys(c1.m);
        for (let j = i + 1; j < list.length; j++) {
          const c2 = list[j];
          // Check overlapping keys for opposite winners
          const diffs = [];
          for (const k of keys1) {
            if (k in c2.m && c1.m[k] !== c2.m[k]) {
              diffs.push(k);
              if (diffs.length > 1) break;
            }
          }
          if (diffs.length === 1) {
            const diffKey = diffs[0];
            const mergedM = { ...c1.m, ...c2.m };
            delete mergedM[diffKey];
            const mergedP = [...c1.p, ...c2.p];

            // Don't resolve across T's own matchup if T's opponent is in points conditions
            if (
              String(diffKey) === String(tMatchupId) &&
              tOppId !== null &&
              mergedP.includes(tOppId)
            ) {
              continue;
            }

            const cand = makeClause(mergedM, mergedP);
            if (!nextMap.has(cand.key)) {
              let alreadySubsumed = false;
              for (const existing of nextMap.values()) {
                if (subsumes(existing, cand)) {
                  alreadySubsumed = true;
                  break;
                }
              }
              if (!alreadySubsumed) {
                nextMap.set(cand.key, cand);
                changed = true;
              }
            }
          }
        }
      }

      if (changed) {
        clauseMap = pruneClauses(nextMap);
      }
    }

    // Convert clauses to structured display conditions
    const formattedClauses = Array.from(clauseMap.values()).map((c) => {
      const conditions = [];
      const involvedMatchupIds = new Set();

      // 1. T's own game condition
      if (tMatchupId !== null && String(tMatchupId) in c.m) {
        involvedMatchupIds.add(tMatchupId);
        if (c.m[tMatchupId] === targetId) {
          conditions.push({ type: "self_win", text: "Win" });
        } else if (tOppId !== null && c.pSet.has(tOppId)) {
          const lead = T.pf - teamsById[tOppId].pf;
          conditions.push({
            type: "lose_by_less",
            margin: lead,
            teamId: tOppId,
            teamName: teamsById[tOppId].name,
          });
        } else {
          conditions.push({ type: "self_loss", text: "Loss" });
        }
      }

      // 2. Other matchup results
      for (const m of matchups) {
        if (m.id === tMatchupId || !(String(m.id) in c.m)) continue;
        involvedMatchupIds.add(m.id);
        const winnerId = c.m[m.id];
        const loserId = winnerId === m.home.teamId ? m.away.teamId : m.home.teamId;
        conditions.push({
          type: "rival_loss",
          teamId: loserId,
          teamName: teamsById[loserId].name,
        });
      }

      // 3. Points tiebreaker conditions
      const sortedP = c.p.slice().sort((a, b) => {
        return teamsById[a].pf - teamsById[b].pf;
      });

      let maxDeficit = 0;
      for (const tid of sortedP) {
        // Already formatted as "Lose by less than X"
        if (
          tid === tOppId &&
          tMatchupId !== null &&
          String(tMatchupId) in c.m &&
          c.m[tMatchupId] !== targetId
        ) {
          continue;
        }

        // Find that rival's matchup so we show it in "Show matchups"
        const rivalMatchup = matchups.find(
          (m) => m.home.teamId === tid || m.away.teamId === tid
        );
        if (rivalMatchup) involvedMatchupIds.add(rivalMatchup.id);

        const diff = T.pf - teamsById[tid].pf;
        if (
          tid === tOppId &&
          tMatchupId !== null &&
          String(tMatchupId) in c.m &&
          c.m[tMatchupId] === targetId
        ) {
          const needed = Math.abs(diff) + 0.01;
          maxDeficit = Math.max(maxDeficit, needed);
          conditions.push({
            type: "win_by",
            margin: needed,
            teamId: tid,
            teamName: teamsById[tid].name,
          });
        } else if (diff > 0) {
          conditions.push({
            type: "stay_ahead",
            lead: diff,
            teamId: tid,
            teamName: teamsById[tid].name,
          });
        } else {
          const needed = Math.abs(diff) + 0.01;
          maxDeficit = Math.max(maxDeficit, needed);
          conditions.push({
            type: "outscore",
            needed,
            teamId: tid,
            teamName: teamsById[tid].name,
          });
        }
      }

      // If T is involved in points comparisons, T's own matchup is also relevant
      if (c.p.length > 0 && tMatchupId !== null) {
        involvedMatchupIds.add(tMatchupId);
      }

      const isPureWin =
        conditions.length === 1 && conditions[0].type === "self_win";
      const isLoseByLess =
        conditions.length === 1 && conditions[0].type === "lose_by_less";

      const prob = computeClauseProb(
        c,
        targetId,
        tMatchupId,
        tOppId,
        teamsById,
        matchups
      );

      return {
        conditions,
        involvedMatchupIds: Array.from(involvedMatchupIds),
        prob,
        sortScore: [
          isPureWin ? 0 : isLoseByLess ? 1 : 2,
          conditions.length,
          c.p.length,
          maxDeficit,
        ],
      };
    });

    // Sort clauses: Win first, then fewest conditions, then fewest point conditions, then smallest point deficit
    formattedClauses.sort((a, b) => {
      for (let i = 0; i < a.sortScore.length; i++) {
        if (a.sortScore[i] !== b.sortScore[i]) {
          return a.sortScore[i] - b.sortScore[i];
        }
      }
      return 0;
    });

    // Collect all relevant matchups across clauses, with T's own matchup first
    const allRelMatchupIds = [];
    if (tMatchupId !== null) allRelMatchupIds.push(tMatchupId);
    for (const fc of formattedClauses) {
      for (const mid of fc.involvedMatchupIds) {
        if (!allRelMatchupIds.includes(mid)) {
          allRelMatchupIds.push(mid);
        }
      }
    }

    return {
      status: "CONTENDING",
      clauses: formattedClauses,
      relevantMatchupIds: allRelMatchupIds,
    };
  }

  return {
    computeWinProb,
    getByeCount,
    solveForTeam,
  };
})();
