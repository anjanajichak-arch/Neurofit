/* ==========================================================================
   NeuroFit — core/engine.js
   The session engine: one pause-aware clock drives every timer, every
   scheduled callback and the timer bar, so nothing leaks and nothing
   double-fires (the classic bug of the old build).

   A game only has to implement `round(ctx)` and call ctx.win()/ctx.lose().
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { $, el, clear, clamp, fmtTime, makeRng } = NF.util;

  const Engine = {
    /* ------------------------------------------------------------ state */
    refs: null,
    game: null,
    session: null,
    running: false,
    paused: false,
    rafId: 0,
    clock: 0,          // ms of un-paused play time since session start
    lastFrame: 0,
    tasks: [],
    taskSeq: 1,
    keyHandler: null,
    roundLocked: false,
    _textAcc: 0,

    /* ------------------------------------------------------------ mount */
    mount(refs) {
      this.refs = refs;
      document.addEventListener("keydown", (e) => this._onKey(e));
      document.addEventListener("visibilitychange", () => {
        if (document.hidden && this.running && !this.paused) this.pause(true);
      });
      window.addEventListener("blur", () => {
        if (this.running && !this.paused) this.pause(true);
      });
    },

    /* ---------------------------------------------------------- session */
    /**
     * @param {object} game  game definition
     * @param {object} opts  { level, daily, onFinish }
     */
    start(game, opts) {
      const o = opts || {};
      this.stop(true);

      const settings = NF.Store.data.settings;
      const level = clamp(o.level || 1, 1, game.maxLevel || 999);
      const rounds = Math.max(1, game.rounds ? game.rounds(level) : 5);
      const lives = (game.lives ? game.lives(level) : 3) + (settings.assist ? 1 : 0);

      this.game = game;
      this.session = {
        gameId: game.id,
        level,
        rounds,
        round: 0,
        lives,
        maxLives: lives,
        score: 0,
        combo: 0,
        bestCombo: 0,
        correct: 0,
        total: 0,
        microCorrect: 0,
        microTotal: 0,
        reactions: [],
        startedAt: Date.now(),
        daily: !!o.daily,
        onFinish: o.onFinish || null,
        seed: o.seed || null,
        cleared: false,
        notes: [],
      };
      this.rng = o.seed ? makeRng(o.seed) : NF.util.rng;
      this.clock = 0;
      this.paused = false;
      this.running = true;
      this.roundLocked = false;
      this.timer = null;

      this._renderShellHead();
      this._updateHud();
      this._loop(true);

      if (game.setup) {
        try { game.setup(this._ctxBase()); } catch (e) { console.error(e); }
      }

      // Short countdown so the player is never surprised by a running clock.
      this._countdown(() => this._beginRound());
    },

    stop(silent) {
      this.running = false;
      this.paused = false;
      this._clearTasks();
      this.timer = null;
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.keyHandler = null;
      if (this.game && this.game.teardown) {
        try { this.game.teardown(); } catch (e) { console.error(e); }
      }
      if (!silent && this.refs) {
        clear(this.refs.stage);
        this._setOverlay(null);
      }
      this.game = null;
    },

    /* --------------------------------------------------------- countdown */
    _countdown(done) {
      const settings = NF.Store.data.settings;
      const skip = document.documentElement.dataset.motion === "off";
      if (skip) { done(); return; }
      let n = 3;
      const overlay = this._setOverlay({
        html: `<div><div class="countdown-num" id="cdNum">3</div><p class="muted">Get ready…</p></div>`,
      });
      NF.Audio.countdown(3);
      const tick = () => {
        n--;
        if (!this.running) return;
        if (n <= 0) {
          this._setOverlay(null);
          done();
          return;
        }
        const node = overlay.querySelector("#cdNum");
        if (node) {
          node.textContent = n === 1 ? "GO" : String(n);
          node.style.animation = "none";
          void node.offsetWidth;
          node.style.animation = "";
        }
        NF.Audio.countdown(n);
        this.after(n === 1 ? 450 : 620, tick);
      };
      this.after(620, tick);
    },

    /* ------------------------------------------------------------ rounds */
    _beginRound() {
      if (!this.running || !this.game) return;
      const s = this.session;
      s.round++;
      this.roundLocked = false;
      this.keyHandler = null;
      this._clearTasks();
      this.timer = null;
      this._roundStartClock = this.clock;

      clear(this.refs.stage);
      this.refs.prompt.innerHTML = "";
      this._updateHud();
      this._setTimerBar(1, "");

      const ctx = this._ctxBase();
      try {
        this.game.round(ctx);
      } catch (e) {
        console.error("[NeuroFit] round error", e);
        NF.Toast.bad("Something glitched — restarting round");
        this.after(600, () => { this.session.round--; this._beginRound(); });
      }
    },

    _ctxBase() {
      const s = this.session;
      const self = this;
      return {
        level: s.level,
        round: s.round,
        rounds: s.rounds,
        stage: this.refs.stage,
        rng: this.rng,
        daily: s.daily,
        session: s,
        /* --- output helpers --- */
        prompt: (html) => { this.refs.prompt.innerHTML = html || ""; },
        setTimer: (sec, opts) => this._armTimer(sec, opts),
        clearTimer: () => { this.timer = null; this._setTimerBar(1, ""); },
        after: (ms, fn) => this.after(ms, fn),
        every: (ms, fn) => this.every(ms, fn),
        cancel: (id) => this.cancel(id),
        now: () => this.clock,
        onKey: (fn) => { this.keyHandler = fn; },
        tally: (c, t) => { s.microCorrect += c; s.microTotal += t; },
        note: (txt) => { if (txt) s.notes.push(txt); },
        reaction: (ms) => { if (ms > 0 && ms < 5000) s.reactions.push(ms); },
        lockInput: () => { this.roundLocked = true; },
        get locked() { return self.roundLocked; },
        /* --- results --- */
        win: (o) => this._roundWin(o || {}),
        lose: (reason, o) => this._roundLose(reason, o || {}),
        finish: (o) => this._finish(o || {}),
        /* --- feedback --- */
        fxGood: (node) => {
          NF.Audio.good();
          NF.Haptics.good();
          if (node) NF.Fx.Particles.burstAt(node, { count: 16, speed: 2.6 });
        },
        fxBad: (node) => {
          NF.Audio.bad();
          NF.Haptics.bad();
          if (node) NF.Fx.shake(node);
        },
      };
    },

    /** Score for a completed round. Speed + combo + level all matter. */
    _roundPoints(quality) {
      const s = this.session;
      const g = this.game;
      const base = (g.base || 100) * (1 + (s.level - 1) * 0.055);
      let speed = 1;
      if (this.timer && this.timer.total > 0) {
        speed = 0.65 + 0.55 * clamp(this.timer.left / this.timer.total, 0, 1);
      }
      const comboMult = 1 + Math.min(s.combo, 10) * 0.1;
      return Math.max(5, Math.round(base * speed * comboMult * (quality == null ? 1 : quality)));
    },

    _roundWin(opts) {
      if (!this.running) return;
      const o = opts || {};
      const s = this.session;
      const pts = o.points != null ? o.points : this._roundPoints(o.quality);
      s.score += pts;
      s.correct++;
      s.total++;
      s.combo++;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      this.timer = null;

      NF.Audio.good();
      if (s.combo >= 3) NF.Audio.combo(s.combo);
      NF.Haptics.good();
      NF.Fx.floatScore(this.refs.stage, `+${pts}`);
      if (s.combo >= 3) NF.Fx.Particles.burstAt(this.refs.stage, { count: 10, speed: 2.2 });
      this._updateHud();

      const delay = o.delay == null ? 620 : o.delay;
      this.after(delay, () => {
        if (s.round >= s.rounds) this._finish({ cleared: true });
        else this._beginRound();
      });
    },

    _roundLose(reason, opts) {
      if (!this.running) return;
      const o = opts || {};
      const s = this.session;
      s.total++;
      s.combo = 0;
      s.lives--;
      this.timer = null;
      if (o.points) s.score += o.points;

      NF.Audio.bad();
      NF.Haptics.bad();
      NF.Fx.floatScore(this.refs.stage, reason ? "✕" : "✕", true);
      NF.Fx.shake(this.refs.shell);
      this._updateHud();
      if (reason) NF.Toast.show(reason, "❌", "bad", 1800);

      const delay = o.delay == null ? 900 : o.delay;
      this.after(delay, () => {
        if (s.lives <= 0) {
          this._finish({ cleared: false, reason: reason });
        } else if (o.advance) {
          // Game asked to move on regardless (block-based games).
          if (s.round >= s.rounds) this._finish({ cleared: false, reason: reason });
          else this._beginRound();
        } else {
          // Retry the failed round with a fresh challenge; lives cap attempts.
          s.round--;
          this._beginRound();
        }
      });
    },

    _finish(opts) {
      if (!this.running) return;
      const o = opts || {};
      const s = this.session;
      const cleared = !!o.cleared;
      s.cleared = cleared;
      s.durationSec = Math.round((Date.now() - s.startedAt) / 1000);
      this.running = false;
      this._clearTasks();
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.timer = null;
      this._setTimerBar(cleared ? 1 : 0, "");

      if (cleared) {
        NF.Audio.fanfare();
        NF.Haptics.win();
        NF.Fx.Particles.confetti(s.level % 10 === 0 ? 140 : 80);
      } else {
        NF.Audio.fail();
      }

      const payload = NF.Progress.commit(this.game, s, o);
      if (this.game && this.game.teardown) {
        try { this.game.teardown(); } catch (e) { console.error(e); }
      }
      if (s.onFinish) s.onFinish(payload);
      else NF.App.showResult(payload);
    },

    /* ------------------------------------------------------------- timer */
    _armTimer(sec, opts) {
      const settings = NF.Store.data.settings;
      const bonus = settings.assist ? 1.25 : 1;
      const total = Math.max(0.5, sec * bonus);
      this.timer = {
        total,
        left: total,
        onEnd: (opts && opts.onEnd) || null,
        silent: !!(opts && opts.silent),
      };
      this._setTimerBar(1, "");
      this._updateHud();
    },

    _setTimerBar(frac, cls) {
      const bar = this.refs.timerFill;
      if (!bar) return;
      bar.style.transform = `scaleX(${clamp(frac, 0, 1)})`;
      bar.className = "timer-fill" + (cls ? " " + cls : "");
    },

    /* -------------------------------------------------------- scheduler */
    /** Pause-aware setTimeout replacement (ms on the engine clock). */
    after(ms, fn) {
      const id = this.taskSeq++;
      this.tasks.push({ id, due: this.clock + ms, fn, repeat: 0 });
      return id;
    },
    every(ms, fn) {
      const id = this.taskSeq++;
      this.tasks.push({ id, due: this.clock + ms, fn, repeat: ms });
      return id;
    },
    cancel(id) {
      const i = this.tasks.findIndex((t) => t.id === id);
      if (i >= 0) this.tasks.splice(i, 1);
    },
    _clearTasks() { this.tasks.length = 0; },

    _runTasks() {
      if (!this.tasks.length) return;
      // Snapshot: callbacks may schedule more work.
      const due = this.tasks.filter((t) => t.due <= this.clock);
      for (const t of due) {
        if (t.repeat) t.due = this.clock + t.repeat;
        else this.cancel(t.id);
        try { t.fn(); } catch (e) { console.error("[NeuroFit] task error", e); }
        if (!this.running) return;
      }
    },

    /* ------------------------------------------------------------- loop */
    _loop(restart) {
      if (restart) this.lastFrame = NF.util.now();
      const frame = (t) => {
        if (!this.running) return;
        const dt = Math.min(80, t - this.lastFrame); // clamp tab-switch jumps
        this.lastFrame = t;
        if (!this.paused) {
          this.clock += dt;
          this._runTasks();
          if (this.running && this.timer) this._tickTimer(dt);
        }
        this.rafId = requestAnimationFrame(frame);
      };
      this.rafId = requestAnimationFrame((t) => {
        this.lastFrame = t;
        frame(t);
      });
    },

    _tickTimer(dt) {
      const T = this.timer;
      T.left -= dt / 1000;
      const frac = clamp(T.left / T.total, 0, 1);
      let cls = "";
      if (frac < 0.18) cls = "crit";
      else if (frac < 0.4) cls = "warn";
      this._setTimerBar(frac, cls);

      this._textAcc += dt;
      if (this._textAcc > 90) {
        this._textAcc = 0;
        if (this.refs.hudTime) this.refs.hudTime.textContent = T.left > 60 ? fmtTime(T.left) : T.left.toFixed(1) + "s";
        if (!T.silent && T.left < 3.6 && T.left > 0) {
          const whole = Math.ceil(T.left);
          if (whole !== this._lastBeep) {
            this._lastBeep = whole;
            NF.Audio.tick();
          }
        }
      }

      if (T.left <= 0) {
        this.timer = null;
        this._lastBeep = null;
        if (T.onEnd) {
          try { T.onEnd(); } catch (e) { console.error(e); }
        } else {
          this._roundLose("Time's up!");
        }
      }
    },

    /* ------------------------------------------------------------ pause */
    pause(auto) {
      if (!this.running || this.paused) return;
      this.paused = true;
      this._setOverlay({
        html: `
          <div>
            <h3>Paused</h3>
            <p class="muted">${auto ? "Auto-paused — welcome back." : "Take a breath. The clock is stopped."}</p>
            <div class="actions">
              <button class="btn btn-primary btn-lg" data-act="resume">Resume</button>
              <button class="btn" data-act="restart">Restart level</button>
              <button class="btn btn-ghost" data-act="quit">Quit</button>
            </div>
            <p class="faint" style="margin-top:14px;font-size:.78rem">
              <span class="kbd">Space</span> resume · <span class="kbd">Esc</span> quit
            </p>
          </div>`,
        onClick: (act) => {
          if (act === "resume") this.resume();
          else if (act === "restart") this.restart();
          else if (act === "quit") this.quit();
        },
      });
      if (this.refs.pauseBtn) this.refs.pauseBtn.textContent = "▶";
    },

    resume() {
      if (!this.running || !this.paused) return;
      this.paused = false;
      this.lastFrame = NF.util.now();
      this._setOverlay(null);
      if (this.refs.pauseBtn) this.refs.pauseBtn.textContent = "❚❚";
    },

    togglePause() { this.paused ? this.resume() : this.pause(false); },

    restart() {
      const g = this.game;
      const level = this.session ? this.session.level : 1;
      const daily = this.session ? this.session.daily : false;
      const onFinish = this.session ? this.session.onFinish : null;
      const seed = this.session ? this.session.seed : null;
      this._setOverlay(null);
      if (g) this.start(g, { level, daily, onFinish, seed });
    },

    quit() {
      this._setOverlay(null);
      const partial = this.session && this.session.score > 0 ? this.session : null;
      if (partial && this.game) {
        // Bank a fraction of an abandoned run so the time isn't wasted.
        NF.Progress.commitPartial(this.game, partial);
      }
      this.stop();
      NF.App.goHome();
    },

    /* ---------------------------------------------------------- overlay */
    _setOverlay(cfg) {
      const ov = this.refs.overlay;
      if (!ov) return null;
      if (!cfg) {
        ov.classList.remove("show");
        ov.innerHTML = "";
        return null;
      }
      ov.innerHTML = cfg.html;
      ov.classList.add("show");
      if (cfg.onClick) {
        ov.onclick = (e) => {
          const btn = e.target.closest("[data-act]");
          if (btn) cfg.onClick(btn.dataset.act);
        };
      } else ov.onclick = null;
      return ov;
    },

    /* --------------------------------------------------------------- UI */
    _renderShellHead() {
      const g = this.game;
      const s = this.session;
      const r = this.refs;
      if (r.gameIcon) r.gameIcon.textContent = g.icon;
      if (r.gameName) r.gameName.textContent = g.name;
      if (r.gameSub) {
        r.gameSub.textContent = `${g.category} · Level ${s.level}${s.daily ? " · Daily Challenge" : ""}`;
      }
      if (r.pauseBtn) r.pauseBtn.textContent = "❚❚";
    },

    _updateHud() {
      const s = this.session;
      const r = this.refs;
      if (!s || !r) return;
      if (r.hudRound) r.hudRound.textContent = `${Math.min(s.round, s.rounds)}/${s.rounds}`;
      if (r.hudScore) r.hudScore.textContent = NF.util.fmtNum(s.score);
      if (r.hudLevel) r.hudLevel.textContent = s.level;
      if (r.hudLives) {
        r.hudLives.innerHTML = "";
        for (let i = 0; i < s.maxLives; i++) {
          r.hudLives.appendChild(el("span", { class: i < s.lives ? "" : "lost", text: "♥" }));
        }
      }
      if (r.comboTag) {
        const show = s.combo >= 2;
        r.comboTag.textContent = `🔥 ${s.combo}× combo`;
        r.comboTag.classList.toggle("show", show);
      }
      if (r.hudTime && !this.timer) r.hudTime.textContent = "—";
    },

    /* ------------------------------------------------------------- keys */
    _onKey(e) {
      // Modal / global shortcuts are handled in app.js; here: gameplay only.
      if (!this.running) return;
      if (document.querySelector(".modal-bg.show")) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.key === "Escape") {
        e.preventDefault();
        if (this.paused) this.quit();
        else this.pause(false);
        return;
      }
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        this.togglePause();
        return;
      }
      if (this.paused) return;
      if (this.keyHandler) {
        try { this.keyHandler(e); } catch (err) { console.error(err); }
      }
    },
  };

  NF.Engine = Engine;
})(window);
