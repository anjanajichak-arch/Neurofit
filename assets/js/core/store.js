/* ==========================================================================
   NeuroFit — core/store.js
   Versioned, migration-aware persistence for the player profile.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { todayKey, clamp } = NF.util;

  const KEY = "neurofit.profile.v2";
  const LEGACY_KEY = "neurofit_progress";
  const SCHEMA = 2;

  /** Long-form rank ladder (player level -> title). */
  const RANKS = [
    { at: 1, name: "Novice", icon: "🌱" },
    { at: 4, name: "Apprentice", icon: "🧩" },
    { at: 8, name: "Adept", icon: "⚡" },
    { at: 13, name: "Analyst", icon: "🔎" },
    { at: 19, name: "Strategist", icon: "♟️" },
    { at: 26, name: "Expert", icon: "🎯" },
    { at: 34, name: "Master", icon: "🏆" },
    { at: 44, name: "Grandmaster", icon: "👑" },
    { at: 56, name: "Neuro Sage", icon: "🧠" },
    { at: 70, name: "Singularity", icon: "🌌" },
  ];

  function emptyGame() {
    return {
      level: 1,
      best: 0,
      bestLevel: 1,
      plays: 0,
      clears: 0,
      score: 0,
      correct: 0,
      total: 0,
      stars: 0,
      timeSpent: 0,
    };
  }

  function defaults() {
    return {
      schema: SCHEMA,
      createdAt: Date.now(),
      xp: 0,
      totalScore: 0,
      games: {},
      stats: {
        plays: 0,
        clears: 0,
        correct: 0,
        total: 0,
        bestStreak: 0,
        streak: 0,
        trainingTime: 0,
        bestReaction: 0,
      },
      history: {},        // { 'YYYY-MM-DD': { xp, plays, score, seconds } }
      daily: { day: null, steps: [], done: 0, streak: 0, lastDone: null, claimed: false },
      achievements: {},   // id -> timestamp
      settings: {
        hue: 258,
        sound: true,
        volume: 0.5,
        haptics: true,
        motion: "auto",   // auto | on | off
        contrast: "normal",
        assist: false,    // extra life + extra time
        showKeys: true,
      },
    };
  }

  const Store = {
    data: defaults(),
    listeners: new Set(),

    load() {
      let raw = null;
      try {
        raw = localStorage.getItem(KEY);
      } catch (e) {
        /* storage blocked — run in memory */
      }
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          this.data = this.migrate(parsed);
        } catch (e) {
          console.warn("[NeuroFit] corrupt save, starting fresh", e);
          this.data = defaults();
        }
      } else {
        this.data = defaults();
        this.importLegacy();
      }
      this.ensureShape();
      return this.data;
    },

    /** Pull scores from the pre-rewrite version so nobody loses progress. */
    importLegacy() {
      let raw = null;
      try {
        raw = localStorage.getItem(LEGACY_KEY);
      } catch (e) { return; }
      if (!raw) return;
      try {
        const old = JSON.parse(raw);
        const map = { memory: "recall", pattern: "logic", math: "math" };
        Object.keys(map).forEach((k) => {
          const id = map[k];
          const g = (this.data.games[id] = emptyGame());
          g.level = clamp(Number((old.levels || {})[k]) || 1, 1, 999);
          g.bestLevel = g.level;
          g.score = Number((old.scores || {})[k]) || 0;
        });
        const s = old.stats || {};
        this.data.totalScore = Number(s.totalScore) || 0;
        this.data.xp = Math.round((Number(s.totalScore) || 0) / 4);
        this.data.stats.plays = Number(s.gamesPlayed) || 0;
        this.data.stats.correct = Number(s.correctAnswers) || 0;
        this.data.stats.total = Number(s.totalAnswers) || 0;
        this.data.stats.bestStreak = Number(s.bestStreak) || 0;
        this.data.stats.trainingTime = Number(s.trainingTime) || 0;
        this.data.legacyImported = true;
      } catch (e) {
        /* ignore */
      }
    },

    migrate(parsed) {
      const base = defaults();
      if (!parsed || typeof parsed !== "object") return base;
      // Deep-ish merge: known containers merged, unknown keys dropped.
      const out = Object.assign(base, parsed);
      out.schema = SCHEMA;
      out.stats = Object.assign(base.stats, parsed.stats || {});
      out.settings = Object.assign(base.settings, parsed.settings || {});
      out.daily = Object.assign(base.daily, parsed.daily || {});
      out.games = parsed.games || {};
      out.history = parsed.history || {};
      out.achievements = parsed.achievements || {};
      return out;
    },

    ensureShape() {
      const d = this.data;
      d.xp = Number(d.xp) || 0;
      d.totalScore = Number(d.totalScore) || 0;
      if (!d.games || typeof d.games !== "object") d.games = {};
      Object.keys(d.games).forEach((id) => {
        d.games[id] = Object.assign(emptyGame(), d.games[id]);
      });
      if (!d.history || typeof d.history !== "object") d.history = {};
    },

    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e) {
        /* quota / private mode — keep playing in memory */
      }
      this.listeners.forEach((fn) => {
        try { fn(this.data); } catch (err) { console.error(err); }
      });
    },

    onChange(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    },

    /* ------------------------------------------------------------ games */
    game(id) {
      if (!this.data.games[id]) this.data.games[id] = emptyGame();
      return this.data.games[id];
    },

    /* --------------------------------------------------------- progress */
    addXp(amount) {
      const before = this.playerLevel();
      this.data.xp += Math.max(0, Math.round(amount));
      const after = this.playerLevel();
      return after > before ? after : 0; // returns new level on level-up
    },

    /** XP needed to reach `level` (level 1 starts at 0). Gentle quadratic. */
    xpForLevel(level) {
      const l = Math.max(1, level) - 1;
      return Math.round(120 * l + 26 * l * l);
    },

    playerLevel() {
      let lvl = 1;
      while (this.data.xp >= this.xpForLevel(lvl + 1) && lvl < 200) lvl++;
      return lvl;
    },

    levelProgress() {
      const lvl = this.playerLevel();
      const cur = this.xpForLevel(lvl);
      const next = this.xpForLevel(lvl + 1);
      return {
        level: lvl,
        into: this.data.xp - cur,
        need: next - cur,
        pct: clamp(((this.data.xp - cur) / Math.max(1, next - cur)) * 100, 0, 100),
      };
    },

    rank() {
      const lvl = this.playerLevel();
      let r = RANKS[0];
      for (const item of RANKS) if (lvl >= item.at) r = item;
      return r;
    },

    accuracy() {
      const s = this.data.stats;
      return s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0;
    },

    /* ---------------------------------------------------------- history */
    today() {
      const k = todayKey();
      if (!this.data.history[k]) this.data.history[k] = { xp: 0, plays: 0, score: 0, seconds: 0 };
      return this.data.history[k];
    },

    logTime(seconds) {
      this.data.stats.trainingTime += seconds;
      this.today().seconds += seconds;
    },

    /** Consecutive days (ending today or yesterday) with any activity. */
    dayStreak() {
      let streak = 0;
      const d = new Date();
      for (let i = 0; i < 400; i++) {
        const k = todayKey(d);
        const h = this.data.history[k];
        if (h && (h.plays > 0 || h.xp > 0)) streak++;
        else if (i > 0 || streak > 0) break;
        d.setDate(d.getDate() - 1);
      }
      return streak;
    },

    /** Trim history to the last 120 days so the save never balloons. */
    prune() {
      const keys = Object.keys(this.data.history).sort();
      if (keys.length > 120) {
        keys.slice(0, keys.length - 120).forEach((k) => delete this.data.history[k]);
      }
    },

    reset() {
      const keepSettings = Object.assign({}, this.data.settings);
      this.data = defaults();
      this.data.settings = keepSettings;
      this.save();
    },

    export() {
      return JSON.stringify(this.data, null, 2);
    },

    import(json) {
      const parsed = JSON.parse(json);
      this.data = this.migrate(parsed);
      this.ensureShape();
      this.save();
    },
  };

  NF.Store = Store;
  NF.RANKS = RANKS;
})(window);
