/* ==========================================================================
   NeuroFit — core/achievements.js
   Declarative badge list. Each entry gets (store, ev) where `ev` describes
   what just happened, and returns true when it should unlock.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;

  const LIST = [
    { id: "first-steps", icon: "👣", name: "First Steps", desc: "Finish your first training session.",
      test: (S) => S.data.stats.plays >= 1 },
    { id: "clean-sweep", icon: "🧼", name: "Clean Sweep", desc: "Clear a level without losing a life.",
      test: (S, ev) => ev.cleared && ev.livesLeft === ev.maxLives },
    { id: "combo-10", icon: "🔥", name: "On Fire", desc: "Reach a 10× combo in one session.",
      test: (S, ev) => ev.bestCombo >= 10 },
    { id: "level-10", icon: "🔟", name: "Double Digits", desc: "Reach level 10 in any game.",
      test: (S, ev) => ev.gameLevel >= 10 },
    { id: "level-25", icon: "🚀", name: "Ascending", desc: "Reach level 25 in any game.",
      test: (S, ev) => ev.gameLevel >= 25 },
    { id: "level-50", icon: "🌠", name: "Half Century", desc: "Reach level 50 in any game.",
      test: (S, ev) => ev.gameLevel >= 50 },
    { id: "level-100", icon: "💯", name: "Centurion", desc: "Reach level 100 in any game.",
      test: (S, ev) => ev.gameLevel >= 100 },
    { id: "score-1k", icon: "⭐", name: "Four Figures", desc: "Score 1,000 points in a single session.",
      test: (S, ev) => ev.score >= 1000 },
    { id: "score-5k", icon: "🌟", name: "Score Machine", desc: "Score 5,000 points in a single session.",
      test: (S, ev) => ev.score >= 5000 },
    { id: "total-50k", icon: "🏦", name: "Cognitive Capital", desc: "Bank 50,000 lifetime points.",
      test: (S) => S.data.totalScore >= 50000 },
    { id: "all-games", icon: "🎡", name: "Well Rounded", desc: "Play every game at least once.",
      test: (S) => NF.Games.all().every((g) => (S.data.games[g.id] || {}).plays > 0) },
    { id: "sharp", icon: "🎯", name: "Sharpshooter", desc: "Finish a session with 100% accuracy over 6+ rounds.",
      test: (S, ev) => ev.cleared && ev.rounds >= 6 && ev.correct === ev.total },
    { id: "fast-hands", icon: "⚡", name: "Fast Hands", desc: "Average under 320 ms in Reflex Grid.",
      test: (S, ev) => ev.gameId === "reflex" && ev.avgReaction > 0 && ev.avgReaction < 320 },
    { id: "nback-4", icon: "🧠", name: "Deep Buffer", desc: "Clear a 4-back session.",
      test: (S, ev) => ev.gameId === "nback" && ev.cleared && ev.level >= 19 },
    { id: "stoic", icon: "🧘", name: "Unshakeable", desc: "Clear a Stroop level with a reversed rule.",
      test: (S, ev) => ev.gameId === "stroop" && ev.cleared && ev.level >= 12 },
    { id: "draw-master", icon: "♟️", name: "Perfect Defence", desc: "Draw the unbeatable Tac-Tactics AI.",
      test: (S, ev) => ev.gameId === "tactics" && ev.notes.includes("draw-perfect") },
    { id: "ai-slayer", icon: "🤖", name: "AI Slayer", desc: "Beat Tac-Tactics on hard or above.",
      test: (S, ev) => ev.gameId === "tactics" && ev.notes.includes("win-hard") },
    { id: "streak-3", icon: "📅", name: "Habit Forming", desc: "Train 3 days in a row.",
      test: (S) => S.dayStreak() >= 3 },
    { id: "streak-7", icon: "🗓️", name: "Seven Day Brain", desc: "Train 7 days in a row.",
      test: (S) => S.dayStreak() >= 7 },
    { id: "daily-done", icon: "✅", name: "Daily Discipline", desc: "Complete a full Daily Challenge.",
      test: (S) => S.data.daily.done >= 3 },
    { id: "marathon", icon: "⏱️", name: "Marathon Mind", desc: "Train for 60 minutes in total.",
      test: (S) => S.data.stats.trainingTime >= 3600 },
    { id: "rank-master", icon: "👑", name: "Master Mind", desc: "Reach the Master rank.",
      test: (S) => S.playerLevel() >= 34 },
  ];

  const Achievements = {
    list: LIST,
    byId: LIST.reduce((m, a) => ((m[a.id] = a), m), {}),

    /** Evaluate everything; returns array of newly unlocked definitions. */
    check(ev) {
      const S = NF.Store;
      const unlocked = [];
      LIST.forEach((a) => {
        if (S.data.achievements[a.id]) return;
        let ok = false;
        try { ok = !!a.test(S, ev || {}); } catch (e) { ok = false; }
        if (ok) {
          S.data.achievements[a.id] = Date.now();
          unlocked.push(a);
        }
      });
      return unlocked;
    },

    count() { return Object.keys(NF.Store.data.achievements).length; },
  };

  NF.Achievements = Achievements;
})(window);
