/* ==========================================================================
   NeuroFit — core/games.js
   Game registry + shared difficulty helpers used by every game module.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { clamp } = NF.util;

  const Games = {
    _list: [],
    _map: {},

    register(def) {
      const game = Object.assign(
        {
          category: "Focus",
          icon: "🎮",
          base: 100,
          maxLevel: 200,
          unlockLevel: 1,
          rounds: () => 5,
          lives: () => 3,
          tutorial: { title: def.name, lines: [] },
        },
        def
      );
      if (!game.id || typeof game.round !== "function") {
        console.error("[NeuroFit] invalid game definition", def);
        return;
      }
      this._list.push(game);
      this._map[game.id] = game;
      return game;
    },

    get(id) { return this._map[id]; },
    all() { return this._list.slice(); },
    categories() {
      const set = [];
      this._list.forEach((g) => { if (!set.includes(g.category)) set.push(g.category); });
      return set;
    },
    isUnlocked(game) {
      return NF.Store.playerLevel() >= (game.unlockLevel || 1);
    },
    unlocked() { return this._list.filter((g) => this.isUnlocked(g)); },
  };

  /* ------------------------------------------------- difficulty helpers */
  const Diff = {
    /** Step through breakpoints: pick(level, [[1,'a'],[10,'b'],[25,'c']]) */
    pick(level, table) {
      let out = table[0][1];
      for (const [at, val] of table) if (level >= at) out = val;
      return out;
    },
    /** Linear ramp that saturates: ramp(level, from, to, span) */
    ramp(level, from, to, span) {
      const t = clamp((level - 1) / Math.max(1, span - 1), 0, 1);
      return from + (to - from) * t;
    },
    /** Integer ramp. */
    rampInt(level, from, to, span) {
      return Math.round(Diff.ramp(level, from, to, span));
    },
    /** Difficulty tier label for the UI. */
    tier(level) {
      if (level < 8) return "Warm-up";
      if (level < 18) return "Steady";
      if (level < 32) return "Sharp";
      if (level < 50) return "Intense";
      if (level < 80) return "Brutal";
      if (level < 120) return "Elite";
      return "Singularity";
    },
  };

  NF.Games = Games;
  NF.Diff = Diff;
})(window);
