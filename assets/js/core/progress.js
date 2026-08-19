/* ==========================================================================
   NeuroFit — core/progress.js
   Turns a finished session into XP, stars, level-ups, achievements,
   history entries and a result payload for the UI.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { clamp } = NF.util;

  const Progress = {
    /** @returns payload consumed by App.showResult() */
    commit(game, s, o) {
      const S = NF.Store;
      const g = S.game(game.id);
      const cleared = !!(o && o.cleared);
      const rec = { ...s };

      // ---- stars ------------------------------------------------------
      let stars = 0;
      if (cleared) {
        stars = 1;
        if (s.lives >= s.maxLives - 1) stars = 2;
        if (s.lives === s.maxLives) stars = 3;
      }

      // ---- xp ---------------------------------------------------------
      let xp = Math.round(s.score / 5);
      if (cleared) xp += 20 + s.level * 2;
      xp += Math.min(30, s.bestCombo * 2);
      if (s.daily) xp = Math.round(xp * 1.5);
      xp = Math.max(1, xp);

      // ---- per-game record --------------------------------------------
      const prevLevel = g.level;
      g.plays++;
      g.score += s.score;
      g.correct += s.correct;
      g.total += s.total;
      g.stars = Math.max(g.stars, stars);
      g.timeSpent += s.durationSec || 0;
      const isBest = s.score > g.best;
      if (isBest) g.best = s.score;
      if (cleared) {
        g.clears++;
        // Only advance if the player cleared at (or above) their current level.
        if (s.level >= g.level) g.level = clamp(s.level + 1, 1, game.maxLevel || 999);
        g.bestLevel = Math.max(g.bestLevel, s.level);
      }

      // ---- global stats -----------------------------------------------
      const st = S.data.stats;
      st.plays++;
      if (cleared) {
        st.clears++;
        st.streak++;
        st.bestStreak = Math.max(st.bestStreak, st.streak);
      } else st.streak = 0;
      st.correct += s.correct + s.microCorrect;
      st.total += s.total + s.microTotal;
      S.data.totalScore += s.score;

      const avgReaction = s.reactions.length
        ? Math.round(s.reactions.reduce((a, b) => a + b, 0) / s.reactions.length)
        : 0;
      if (avgReaction > 0 && (st.bestReaction === 0 || avgReaction < st.bestReaction)) {
        st.bestReaction = avgReaction;
      }

      // ---- history ------------------------------------------------------
      const today = S.today();
      today.plays++;
      today.xp += xp;
      today.score += s.score;
      today.seconds += s.durationSec || 0;
      S.logTime(0); // history bookkeeping only; live seconds tracked elsewhere
      S.prune();

      // ---- player level ---------------------------------------------------
      const beforeLevel = S.playerLevel();
      S.data.xp += xp;
      const afterLevel = S.playerLevel();
      const playerLevelUp = afterLevel > beforeLevel ? afterLevel : 0;

      // ---- daily challenge ------------------------------------------------
      let dailyProgressed = false;
      if (s.daily && cleared) dailyProgressed = NF.Daily.markDone(game.id, s.score);

      // ---- achievements ---------------------------------------------------
      const unlocked = NF.Achievements.check({
        gameId: game.id,
        cleared,
        level: s.level,
        gameLevel: g.level,
        score: s.score,
        rounds: s.rounds,
        correct: s.correct,
        total: s.total,
        livesLeft: s.lives,
        maxLives: s.maxLives,
        bestCombo: s.bestCombo,
        avgReaction,
        notes: s.notes || [],
      });

      S.save();

      return {
        game,
        session: rec,
        cleared,
        stars,
        xp,
        score: s.score,
        accuracy: s.total ? Math.round((s.correct / s.total) * 100) : 0,
        bestCombo: s.bestCombo,
        avgReaction,
        isBest,
        prevLevel,
        nextLevel: g.level,
        levelUp: g.level > prevLevel,
        playerLevelUp,
        unlocked,
        dailyProgressed,
        reason: (o && o.reason) || "",
      };
    },

    /** Player bailed out mid-run: keep a slice of the score, no level-up. */
    commitPartial(game, s) {
      const S = NF.Store;
      const g = S.game(game.id);
      const kept = Math.round(s.score * 0.4);
      g.score += kept;
      g.plays++;
      g.timeSpent += Math.round((Date.now() - s.startedAt) / 1000);
      S.data.totalScore += kept;
      S.data.xp += Math.round(kept / 6);
      S.data.stats.plays++;
      S.data.stats.streak = 0;
      const today = S.today();
      today.plays++;
      today.score += kept;
      S.save();
      if (kept > 0) NF.Toast.show(`Banked ${kept} pts from that run`, "💾", "", 2200);
    },
  };

  NF.Progress = Progress;
})(window);
