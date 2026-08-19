/* ==========================================================================
   NeuroFit — core/daily.js
   A deterministic, date-seeded 3-game challenge with a streak counter.
   Everyone with the same date gets the same challenge.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { todayKey, hashString, makeRng, clamp } = NF.util;

  const Daily = {
    build() {
      const S = NF.Store;
      const key = todayKey();
      if (S.data.daily.day === key && S.data.daily.steps.length) return S.data.daily;

      const rng = makeRng(hashString("neurofit-" + key));
      const pool = NF.Games.all().filter((g) => NF.Games.isUnlocked(g));
      const source = pool.length >= 3 ? pool : NF.Games.all();
      const picks = rng.shuffle(source).slice(0, 3);

      // Yesterday's streak survives only if yesterday was completed.
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const keepStreak = S.data.daily.lastDone === todayKey(y) || S.data.daily.lastDone === key;

      S.data.daily = {
        day: key,
        steps: picks.map((g) => {
          const lvl = clamp(S.game(g.id).level + rng.int(0, 2), 1, g.maxLevel);
          return { id: g.id, level: lvl, done: false, score: 0 };
        }),
        done: 0,
        streak: keepStreak ? S.data.daily.streak || 0 : 0,
        lastDone: S.data.daily.lastDone || null,
        claimed: S.data.daily.day === key ? !!S.data.daily.claimed : false,
      };
      S.save();
      return S.data.daily;
    },

    current() { return this.build(); },

    nextStep() {
      const d = this.build();
      return d.steps.find((s) => !s.done) || null;
    },

    markDone(gameId, score) {
      const S = NF.Store;
      const d = this.build();
      const step = d.steps.find((s) => s.id === gameId && !s.done);
      if (!step) return false;
      step.done = true;
      step.score = score;
      d.done = d.steps.filter((s) => s.done).length;
      if (d.done >= d.steps.length && !d.claimed) {
        d.claimed = true;
        d.streak = (d.streak || 0) + 1;
        d.lastDone = todayKey();
        const bonus = 150 + d.streak * 25;
        S.data.xp += bonus;
        NF.Toast.good(`Daily Challenge complete! +${bonus} XP · ${d.streak}-day streak`, "🏅");
        NF.Fx.Particles.confetti(140);
      }
      S.save();
      return true;
    },

    isComplete() {
      const d = this.build();
      return d.done >= d.steps.length;
    },
  };

  NF.Daily = Daily;
})(window);
