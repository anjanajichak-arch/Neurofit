/* ==========================================================================
   NeuroFit — app.js
   Views, dashboard, launch/result/settings/stats UI, keyboard shortcuts,
   session time tracking. Boots everything once the DOM is ready.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { $, el, clear, clamp, fmtNum, fmtDuration, todayKey, dayOffsetKey } = NF.util;

  /* ====================================================== modal manager */
  const Modal = {
    stack: [],
    open(cfg) {
      const bg = el("div", { class: "modal-bg" });
      const modal = el("div", { class: "modal" + (cfg.wide ? " modal-wide" : "") });
      if (cfg.title || cfg.closable !== false) {
        modal.appendChild(
          el("div", { class: "modal-head" }, [
            el("div", {}, [
              cfg.title ? el("h2", { text: cfg.title }) : null,
              cfg.subtitle ? el("p", { class: "muted", text: cfg.subtitle }) : null,
            ]),
            cfg.closable === false ? null : el("button", { class: "icon-btn", type: "button", text: "✕", onclick: () => this.close(bg) }),
          ])
        );
      }
      const body = el("div", { class: "modal-body" });
      if (typeof cfg.body === "string") body.innerHTML = cfg.body;
      else if (cfg.body) body.appendChild(cfg.body);
      modal.appendChild(body);

      if (cfg.actions && cfg.actions.length) {
        const foot = el("div", { class: "modal-foot" });
        cfg.actions.forEach((a) => {
          foot.appendChild(
            el("button", {
              class: "btn " + (a.kind || ""),
              type: "button",
              text: a.label,
              onclick: () => {
                if (a.close !== false) this.close(bg);
                if (a.onClick) a.onClick();
              },
            })
          );
        });
        modal.appendChild(foot);
      }

      bg.appendChild(modal);
      bg.addEventListener("click", (e) => {
        if (e.target === bg && cfg.closable !== false) this.close(bg);
      });
      document.body.appendChild(bg);
      requestAnimationFrame(() => bg.classList.add("show"));
      bg._onClose = cfg.onClose;
      this.stack.push(bg);
      const focusable = modal.querySelector(".btn-primary, .btn, button");
      if (focusable) setTimeout(() => focusable.focus(), 60);
      return { bg, modal, body, close: () => this.close(bg) };
    },
    close(bg) {
      const node = bg || this.stack[this.stack.length - 1];
      if (!node) return;
      node.classList.remove("show");
      setTimeout(() => node.remove(), 240);
      this.stack = this.stack.filter((m) => m !== node);
      if (node._onClose) node._onClose();
    },
    closeAll() { this.stack.slice().forEach((m) => this.close(m)); },
    get top() { return this.stack[this.stack.length - 1]; },
  };

  /* ================================================================ app */
  const App = {
    view: "home",
    filter: "All",
    timeTicker: 0,

    init() {
      NF.Store.load();
      const s = NF.Store.data.settings;

      this.applySettings();
      NF.Audio.init(s);
      NF.Haptics.init(s);
      NF.Fx.mount();

      this.refs = {
        shell: $("#gameShell"),
        stage: $("#stage"),
        prompt: $("#stagePrompt"),
        overlay: $("#overlay"),
        timerFill: $("#timerFill"),
        gameIcon: $("#gameIcon"),
        gameName: $("#gameName"),
        gameSub: $("#gameSub"),
        pauseBtn: $("#btnPause"),
        hudRound: $("#hudRound"),
        hudScore: $("#hudScore"),
        hudLevel: $("#hudLevel"),
        hudLives: $("#hudLives"),
        hudTime: $("#hudTime"),
        comboTag: $("#comboTag"),
      };
      NF.Engine.mount(this.refs);

      this.bindChrome();
      this.renderHome();
      this.renderHeader();
      this.startClock();

      NF.Store.onChange(() => {
        this.renderHeader();
        if (this.view === "home") this.renderHome();
        if (this.view === "stats") this.renderStats();
      });

      if (NF.Store.data.legacyImported) {
        NF.Toast.show("Imported your progress from the classic version", "📦");
      }
      if (NF.Store.data.stats.plays === 0) {
        setTimeout(() => NF.Toast.show("Welcome to NeuroFit — pick a game or hit Quick Train", "🧠", "", 4200), 900);
      }
    },

    /* ------------------------------------------------------------ chrome */
    bindChrome() {
      $("#brand").addEventListener("click", () => this.goHome());
      $("#btnStats").addEventListener("click", () => this.showView("stats"));
      $("#btnSettings").addEventListener("click", () => this.openSettings());
      $("#btnQuick").addEventListener("click", () => this.quickTrain());
      $("#btnDaily").addEventListener("click", () => this.startDaily());
      $("#btnHelp").addEventListener("click", () => {
        const g = NF.Engine.game;
        if (g) this.openTutorial(g);
      });
      $("#btnQuit").addEventListener("click", () => {
        if (NF.Engine.running) NF.Engine.quit();
        else this.goHome();
      });
      $("#btnPause").addEventListener("click", () => NF.Engine.togglePause());
      $("#backHome").addEventListener("click", () => this.goHome());

      // Global keys (modal-aware).
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && Modal.stack.length) {
          Modal.close();
          e.preventDefault();
          return;
        }
        if (Modal.stack.length) return;
        if (this.view === "home") {
          if (e.key === "q" || e.key === "Q") this.quickTrain();
          if (e.key === "d" || e.key === "D") this.startDaily();
          if (e.key === "s" || e.key === "S") this.showView("stats");
        }
        if (e.key === "h" || e.key === "H") {
          if (!NF.Engine.running) this.goHome();
        }
      });

      // Back button / swipe-back leaves the current game instead of the app.
      window.addEventListener("popstate", () => {
        if (Modal.stack.length) { Modal.closeAll(); return; }
        if (this.view !== "home") {
          this._fromPop = true;
          this.goHome();
          this._fromPop = false;
        }
      });

      // Card spotlight follows the pointer.
      document.addEventListener("pointermove", (e) => {
        const card = e.target.closest && e.target.closest(".game-card");
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
        card.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
      }, { passive: true });
    },

    /** Count real training seconds (visible + not paused). */
    startClock() {
      let acc = 0;
      setInterval(() => {
        if (document.hidden) return;
        const playing = NF.Engine.running && !NF.Engine.paused;
        if (!playing) return;
        NF.Store.data.stats.trainingTime++;
        NF.Store.today().seconds++;
        acc++;
        if (acc >= 20) { acc = 0; NF.Store.save(); }
      }, 1000);
      window.addEventListener("beforeunload", () => NF.Store.save());
    },

    /* ---------------------------------------------------------- settings */
    applySettings() {
      const s = NF.Store.data.settings;
      document.documentElement.style.setProperty("--hue", s.hue);
      document.documentElement.dataset.motion = s.motion === "auto" ? "" : s.motion;
      document.documentElement.dataset.contrast = s.contrast;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", `hsl(${s.hue} 40% 8%)`);
    },

    /* ------------------------------------------------------------- views */
    showView(name) {
      this.view = name;
      ["home", "game", "stats"].forEach((v) => {
        const node = $("#view" + v.charAt(0).toUpperCase() + v.slice(1));
        if (node) node.classList.toggle("active", v === name);
      });
      if (name === "stats") this.renderStats();
      if (name === "home") this.renderHome();
      window.scrollTo({ top: 0, behavior: "smooth" });
    },

    goHome() {
      if (NF.Engine.running) NF.Engine.stop();
      NF.Store.save();
      if (!this._fromPop) this.pushRoute("#home");
      this.showView("home");
    },

    pushRoute(hash) {
      try {
        if (window.location.hash !== hash && window.history && window.history.pushState) {
          window.history.pushState({ nf: hash }, "", hash);
        }
      } catch (e) { /* file:// or blocked history — routing is optional */ }
    },

    /* ------------------------------------------------------------ header */
    renderHeader() {
      const S = NF.Store;
      const p = S.levelProgress();
      const rank = S.rank();
      $("#hdrLevel").textContent = p.level;
      $("#hdrRank").textContent = `${rank.icon} ${rank.name}`;
      $("#hdrScore").textContent = fmtNum(S.data.totalScore);
      $("#xpFill").style.width = p.pct + "%";
      $("#xpInto").textContent = `${fmtNum(p.into)} / ${fmtNum(p.need)} XP`;
    },

    /* -------------------------------------------------------------- home */
    renderHome() {
      const S = NF.Store;
      const rank = S.rank();
      const p = S.levelProgress();

      $("#heroRank").textContent = `${rank.icon} ${rank.name} · Level ${p.level}`;
      $("#heroSub").textContent =
        S.data.stats.plays === 0
          ? "Eleven training modes, endless levels, one goal: a faster, sharper brain."
          : `You've completed ${fmtNum(S.data.stats.plays)} sessions and banked ${fmtNum(S.data.totalScore)} points. Keep the streak alive.`;

      /* stats strip */
      const streak = S.dayStreak();
      const stats = [
        { icon: "🔥", k: "Day streak", v: streak + (streak === 1 ? " day" : " days") },
        { icon: "⏱️", k: "Time trained", v: fmtDuration(S.data.stats.trainingTime) },
        { icon: "🎯", k: "Accuracy", v: S.accuracy() + "%" },
        { icon: "🏅", k: "Badges", v: `${NF.Achievements.count()}/${NF.Achievements.list.length}` },
        { icon: "⚡", k: "Best reaction", v: S.data.stats.bestReaction ? S.data.stats.bestReaction + " ms" : "–" },
      ];
      const grid = clear($("#statsGrid"));
      stats.forEach((s) => {
        grid.appendChild(
          el("div", { class: "stat" }, [
            el("div", { class: "stat-ico", text: s.icon }),
            el("div", {}, [el("h4", { text: s.k }), el("p", { text: String(s.v) })]),
          ])
        );
      });

      this.renderDaily();
      this.renderFilters();
      this.renderGames();
    },

    renderDaily() {
      const d = NF.Daily.current();
      const list = clear($("#dailyList"));
      d.steps.forEach((step, i) => {
        const g = NF.Games.get(step.id);
        if (!g) return;
        list.appendChild(
          el("div", { class: "daily-step" + (step.done ? " done" : "") }, [
            el("span", { class: "dot", text: step.done ? "✓" : String(i + 1) }),
            el("span", { class: "who", text: `${g.icon} ${g.name}` }),
            el("span", { class: "lvl", text: step.done ? `${fmtNum(step.score)} pts` : `Level ${step.level}` }),
          ])
        );
      });
      $("#dailyMeta").textContent = d.streak > 0 ? `🔥 ${d.streak}-day daily streak` : "Complete all three for bonus XP";
      const btn = $("#btnDaily");
      btn.textContent = NF.Daily.isComplete() ? "Daily complete ✓" : `Start daily (${d.done}/${d.steps.length})`;
      btn.disabled = NF.Daily.isComplete();
    },

    renderFilters() {
      const wrap = clear($("#filters"));
      const cats = ["All"].concat(NF.Games.categories());
      cats.forEach((c) => {
        wrap.appendChild(
          el("button", {
            class: "chip" + (this.filter === c ? " active" : ""),
            type: "button",
            text: c,
            onclick: () => { this.filter = c; this.renderFilters(); this.renderGames(); },
          })
        );
      });
    },

    renderGames() {
      const grid = clear($("#gameGrid"));
      const playerLevel = NF.Store.playerLevel();
      NF.Games.all()
        .filter((g) => this.filter === "All" || g.category === this.filter)
        .forEach((g) => {
          const rec = NF.Store.game(g.id);
          const locked = playerLevel < (g.unlockLevel || 1);
          const pct = clamp((rec.level / 60) * 100, 3, 100);
          const card = el("button", { class: "game-card" + (locked ? " locked" : ""), type: "button" }, [
            el("div", { class: "gc-top" }, [
              el("div", { class: "gc-ico", text: g.icon }),
              el("span", { class: "gc-cat", text: g.category }),
            ]),
            el("h3", { text: g.name }),
            el("p", { text: g.desc }),
            el("div", { class: "gc-bar" }, el("i", { style: { width: pct + "%" } })),
            el("div", { class: "gc-foot" }, [
              el("span", { class: "gc-level", text: `Level ${rec.level}` }),
              el("span", { class: "gc-best", text: rec.best ? `best ${fmtNum(rec.best)}` : "not played" }),
            ]),
            locked ? el("div", { class: "gc-lock", text: `🔒 Unlocks at player level ${g.unlockLevel}` }) : null,
          ]);
          card.addEventListener("click", () => {
            if (locked) {
              NF.Toast.show(`Reach player level ${g.unlockLevel} to unlock ${g.name}`, "🔒");
              return;
            }
            this.openLaunch(g);
          });
          grid.appendChild(card);
        });
    },

    /* ------------------------------------------------------------ launch */
    openLaunch(game) {
      const rec = NF.Store.game(game.id);
      let level = rec.level;

      const levelLabel = el("div", { class: "result-cell" }, [
        el("div", { class: "k", text: "Level" }),
        el("div", { class: "v", text: String(level) }),
      ]);
      const tierLabel = el("div", { class: "result-cell" }, [
        el("div", { class: "k", text: "Tier" }),
        el("div", { class: "v", text: NF.Diff.tier(level) }),
      ]);
      const roundsLabel = el("div", { class: "result-cell" }, [
        el("div", { class: "k", text: "Rounds" }),
        el("div", { class: "v", text: String(game.rounds(level)) }),
      ]);

      const setLevel = (v) => {
        level = clamp(v, 1, Math.max(1, rec.bestLevel + 1));
        levelLabel.querySelector(".v").textContent = String(level);
        tierLabel.querySelector(".v").textContent = NF.Diff.tier(level);
        roundsLabel.querySelector(".v").textContent = String(game.rounds(level));
        slider.value = level;
      };

      const slider = el("input", {
        type: "range",
        min: 1,
        max: String(Math.max(1, rec.bestLevel + 1)),
        value: String(level),
        style: { width: "100%" },
        oninput: (e) => setLevel(Number(e.target.value)),
      });

      const body = el("div", {}, [
        el("p", { class: "muted", text: game.desc }),
        el("div", { class: "result-grid" }, [levelLabel, tierLabel, roundsLabel]),
        el("div", { class: "group-title", text: "Choose your level" }),
        slider,
        el("div", { class: "row-inline", style: { marginTop: "10px" } }, [
          el("button", { class: "btn btn-sm", type: "button", text: "−5", onclick: () => setLevel(level - 5) }),
          el("button", { class: "btn btn-sm", type: "button", text: "−1", onclick: () => setLevel(level - 1) }),
          el("button", { class: "btn btn-sm", type: "button", text: "Current", onclick: () => setLevel(rec.level) }),
          el("button", { class: "btn btn-sm", type: "button", text: "+1", onclick: () => setLevel(level + 1) }),
        ]),
        el("p", { class: "hint", style: { marginTop: "12px" },
          text: `Best score ${fmtNum(rec.best)} · cleared ${rec.clears} time${rec.clears === 1 ? "" : "s"} · furthest level ${rec.bestLevel}` }),
      ]);

      Modal.open({
        title: `${game.icon} ${game.name}`,
        subtitle: game.category,
        body,
        actions: [
          { label: "How to play", onClick: () => this.openTutorial(game) },
          { label: "Start", kind: "btn-primary", onClick: () => this.play(game, level) },
        ],
      });
    },

    openTutorial(game) {
      const t = game.tutorial || { title: game.name, lines: [] };
      const body = el("div", {}, [
        el("ul", { style: { margin: "0 0 4px 18px", display: "grid", gap: "9px", color: "var(--muted)" } },
          (t.lines || []).map((line) => el("li", { html: line }))),
        el("p", { class: "hint", style: { marginTop: "14px" },
          html: "<span class='kbd'>Space</span> pause · <span class='kbd'>Esc</span> quit · number keys pick answers" }),
      ]);
      Modal.open({ title: `${game.icon} ${t.title || game.name}`, body, actions: [{ label: "Got it", kind: "btn-primary" }] });
    },

    play(game, level, opts) {
      Modal.closeAll();
      this.pushRoute("#play");
      this.showView("game");
      NF.Engine.start(game, Object.assign({ level }, opts || {}));
    },

    quickTrain() {
      const pool = NF.Games.unlocked();
      const game = pool[Math.floor(Math.random() * pool.length)];
      const rec = NF.Store.game(game.id);
      NF.Toast.show(`Quick Train: ${game.icon} ${game.name}`, "🎲", "", 2000);
      this.play(game, rec.level);
    },

    startDaily() {
      const step = NF.Daily.nextStep();
      if (!step) {
        NF.Toast.good("Today's challenge is already complete!", "🏅");
        return;
      }
      const game = NF.Games.get(step.id);
      if (!game) return;
      const seed = NF.util.hashString(todayKey() + step.id);
      this.play(game, step.level, { daily: true, seed });
    },

    /* ------------------------------------------------------------ result */
    showResult(p) {
      const cleared = p.cleared;
      const stars = "★★★".slice(0, p.stars) + "☆☆☆".slice(0, 3 - p.stars);

      const body = el("div", {}, [
        el("div", { class: "result-ico", text: cleared ? (p.stars === 3 ? "🏆" : "🎉") : "💥" }),
        el("h2", { class: "center", style: { marginTop: "6px" }, text: cleared ? "Level cleared!" : "Session over" }),
        el("div", { class: "center", style: { fontSize: "1.4rem", color: "var(--warn)", letterSpacing: "4px" }, text: cleared ? stars : "" }),
        el("div", { class: "result-score", text: `+${fmtNum(p.score)}` }),
        el("p", { class: "center muted", text: p.reason || (cleared ? "Clean work. The next level is already harder." : "Every failed run still trains the network.") }),
        el("div", { class: "result-grid" }, [
          cell("XP", "+" + fmtNum(p.xp)),
          cell("Accuracy", p.accuracy + "%"),
          cell("Best combo", p.bestCombo + "×"),
          p.avgReaction ? cell("Avg reaction", p.avgReaction + " ms") : null,
          cell("Next level", String(p.nextLevel)),
        ].filter(Boolean)),
        p.isBest ? el("p", { class: "center", style: { color: "var(--good)", marginTop: "10px", fontWeight: 700 }, text: "🥇 New personal best for this game!" }) : null,
        p.playerLevelUp ? el("p", { class: "center", style: { color: "var(--accent)", marginTop: "6px", fontWeight: 700 }, text: `⬆️ Player level ${p.playerLevelUp} — ${NF.Store.rank().name}` }) : null,
        p.unlocked && p.unlocked.length
          ? el("div", { style: { marginTop: "14px" } }, [
              el("div", { class: "group-title", text: "Unlocked" }),
              el("div", { class: "ach-grid" }, p.unlocked.map((a) =>
                el("div", { class: "ach unlocked" }, [
                  el("div", { class: "a-ico", text: a.icon }),
                  el("div", {}, [el("h4", { text: a.name }), el("p", { text: a.desc })]),
                ])
              )),
            ])
          : null,
      ]);

      function cell(k, v) {
        return el("div", { class: "result-cell" }, [el("div", { class: "k", text: k }), el("div", { class: "v", text: v })]);
      }

      const actions = [];
      const game = p.game;
      if (p.session.daily) {
        actions.push({ label: "Back to dashboard", onClick: () => this.goHome() });
        const next = NF.Daily.nextStep();
        if (next) actions.push({ label: "Next daily game", kind: "btn-primary", onClick: () => this.startDaily() });
      } else {
        actions.push({ label: "Dashboard", onClick: () => this.goHome() });
        actions.push({ label: "Retry", onClick: () => this.play(game, p.session.level) });
        if (cleared) actions.push({ label: `Level ${p.nextLevel} →`, kind: "btn-primary", onClick: () => this.play(game, p.nextLevel) });
      }

      Modal.open({ body, actions, closable: true, onClose: () => { if (this.view === "game" && !NF.Engine.running) this.goHome(); } });
      if (p.unlocked) p.unlocked.forEach((a, i) => setTimeout(() => NF.Toast.good(`${a.name} unlocked`, a.icon), 400 + i * 700));
    },

    /* ---------------------------------------------------------- settings */
    openSettings() {
      const s = NF.Store.data.settings;
      const body = el("div", {});

      const row = (label, hint, control) =>
        el("div", { class: "row" }, [
          el("div", {}, [el("div", { class: "label", text: label }), hint ? el("div", { class: "hint", text: hint }) : null]),
          control,
        ]);

      const toggle = (checked, onChange) => {
        const input = el("input", { type: "checkbox", onchange: (e) => onChange(e.target.checked) });
        input.checked = checked;
        return el("label", { class: "switch" }, [input, el("span", { class: "track" })]);
      };

      // Theme
      body.appendChild(el("div", { class: "group-title", text: "Appearance" }));
      const swatches = el("div", { class: "swatches" });
      [258, 288, 200, 168, 130, 36, 8, 320].forEach((h) => {
        const dot = el("button", {
          class: "swatch" + (s.hue === h ? " active" : ""),
          type: "button",
          style: { background: `hsl(${h} 80% 60%)` },
          onclick: () => {
            s.hue = h;
            NF.Store.save();
            this.applySettings();
            Array.from(swatches.children).forEach((c) => c.classList.remove("active"));
            dot.classList.add("active");
            NF.Audio.click();
          },
        });
        swatches.appendChild(dot);
      });
      body.appendChild(row("Accent colour", "Recolours the whole interface", swatches));
      body.appendChild(row("High contrast", "Stronger borders and brighter text",
        toggle(s.contrast === "high", (v) => { s.contrast = v ? "high" : "normal"; NF.Store.save(); this.applySettings(); })));
      body.appendChild(row("Reduce motion", "Disables animations and particles",
        toggle(s.motion === "off", (v) => { s.motion = v ? "off" : "auto"; NF.Store.save(); this.applySettings(); })));

      // Feedback
      body.appendChild(el("div", { class: "group-title", text: "Feedback" }));
      body.appendChild(row("Sound", "Tones, cues and fanfares",
        toggle(s.sound, (v) => { s.sound = v; NF.Audio.setEnabled(v); NF.Store.save(); if (v) NF.Audio.good(); })));
      const vol = el("input", {
        type: "range", min: "0", max: "1", step: "0.05", value: String(s.volume),
        oninput: (e) => { s.volume = Number(e.target.value); NF.Audio.setVolume(s.volume); },
        onchange: () => { NF.Store.save(); NF.Audio.click(); },
      });
      body.appendChild(row("Volume", null, vol));
      body.appendChild(row("Haptics", NF.Haptics.can ? "Vibration on supported devices" : "Not supported on this device",
        toggle(s.haptics, (v) => { s.haptics = v; NF.Haptics.setEnabled(v); NF.Store.save(); NF.Haptics.good(); })));

      // Gameplay
      body.appendChild(el("div", { class: "group-title", text: "Gameplay" }));
      body.appendChild(row("Assist mode", "+1 life and 25% more time in every game",
        toggle(s.assist, (v) => { s.assist = v; NF.Store.save(); })));
      body.appendChild(row("Show key hints", "Number badges on answer buttons",
        toggle(s.showKeys !== false, (v) => { s.showKeys = v; NF.Store.save(); })));

      // Data
      body.appendChild(el("div", { class: "group-title", text: "Data" }));
      body.appendChild(row("Export progress", "Copy a backup of your save",
        el("button", {
          class: "btn btn-sm", type: "button", text: "Export",
          onclick: () => {
            const json = NF.Store.export();
            navigator.clipboard && navigator.clipboard.writeText(json).then(
              () => NF.Toast.good("Save copied to clipboard", "📋"),
              () => this.showJson(json)
            );
            if (!navigator.clipboard) this.showJson(json);
          },
        })));
      body.appendChild(row("Import progress", "Paste a previously exported save",
        el("button", { class: "btn btn-sm", type: "button", text: "Import", onclick: () => this.importDialog() })));
      body.appendChild(row("Reset everything", "Deletes levels, scores and badges",
        el("button", {
          class: "btn btn-sm btn-danger", type: "button", text: "Reset",
          onclick: () => {
            Modal.open({
              title: "Reset all progress?",
              body: "<p class='muted'>This wipes every level, score and badge. Settings are kept. This cannot be undone.</p>",
              actions: [
                { label: "Cancel" },
                { label: "Reset", kind: "btn-danger", onClick: () => { NF.Store.reset(); Modal.closeAll(); this.renderHome(); NF.Toast.show("Progress reset", "🔄"); } },
              ],
            });
          },
        })));

      Modal.open({ title: "Settings", body, actions: [{ label: "Done", kind: "btn-primary" }] });
    },

    showJson(json) {
      const ta = el("textarea", {
        style: { width: "100%", height: "200px", background: "var(--panel-2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: "10px", padding: "10px", fontFamily: "var(--mono)", fontSize: ".78rem" },
      });
      ta.value = json;
      Modal.open({ title: "Your save data", body: ta, actions: [{ label: "Close" }] });
    },

    importDialog() {
      const ta = el("textarea", {
        placeholder: "Paste your exported save JSON here",
        style: { width: "100%", height: "180px", background: "var(--panel-2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: "10px", padding: "10px", fontFamily: "var(--mono)", fontSize: ".78rem" },
      });
      Modal.open({
        title: "Import progress",
        body: ta,
        actions: [
          { label: "Cancel" },
          {
            label: "Import", kind: "btn-primary",
            onClick: () => {
              try {
                NF.Store.import(ta.value.trim());
                this.applySettings();
                this.renderHome();
                NF.Toast.good("Progress imported", "📥");
              } catch (e) {
                NF.Toast.bad("That doesn't look like a NeuroFit save");
              }
            },
          },
        ],
      });
    },

    /* ------------------------------------------------------------- stats */
    renderStats() {
      const S = NF.Store;
      const root = clear($("#statsBody"));
      const p = S.levelProgress();
      const rank = S.rank();

      /* profile */
      root.appendChild(
        el("div", { class: "panel" }, [
          el("h3", { text: "👤 Profile" }),
          el("div", { class: "result-grid" }, [
            statCell("Rank", `${rank.icon} ${rank.name}`),
            statCell("Player level", String(p.level)),
            statCell("Total XP", fmtNum(S.data.xp)),
            statCell("Lifetime score", fmtNum(S.data.totalScore)),
            statCell("Sessions", fmtNum(S.data.stats.plays)),
            statCell("Levels cleared", fmtNum(S.data.stats.clears)),
            statCell("Accuracy", S.accuracy() + "%"),
            statCell("Best clear streak", String(S.data.stats.bestStreak)),
            statCell("Time trained", fmtDuration(S.data.stats.trainingTime)),
            statCell("Best reaction", S.data.stats.bestReaction ? S.data.stats.bestReaction + " ms" : "–"),
            statCell("Day streak", S.dayStreak() + "d"),
            statCell("Daily streak", (S.data.daily.streak || 0) + "d"),
          ]),
        ])
      );

      /* activity chart */
      const bars = el("div", { class: "bars" });
      const days = [];
      for (let i = 6; i >= 0; i--) days.push(dayOffsetKey(-i));
      const maxXp = Math.max(60, ...days.map((k) => (S.data.history[k] || {}).xp || 0));
      days.forEach((k, i) => {
        const h = (S.data.history[k] || {}).xp || 0;
        const label = new Date(k + "T00:00:00").toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2);
        bars.appendChild(
          el("div", { class: "bar" + (k === todayKey() ? " today" : "") }, [
            el("i", { style: { height: Math.max(3, (h / maxXp) * 118) + "px" }, title: `${h} XP` }),
            el("span", { text: label }),
          ])
        );
      });
      root.appendChild(el("div", { class: "panel" }, [el("h3", { text: "📈 Last 7 days (XP)" }), bars]));

      /* per-game table */
      const table = el("table", { class: "mini-table" }, [
        el("thead", {}, el("tr", {}, [
          el("th", { text: "Game" }), el("th", { text: "Level" }), el("th", { text: "Best" }),
          el("th", { text: "Plays" }), el("th", { text: "Clears" }), el("th", { text: "Accuracy" }),
        ])),
      ]);
      const tbody = el("tbody");
      NF.Games.all().forEach((g) => {
        const r = S.game(g.id);
        tbody.appendChild(
          el("tr", {}, [
            el("td", { html: `<span class="g-ico">${g.icon}</span>${g.name}` }),
            el("td", { text: String(r.level) }),
            el("td", { text: fmtNum(r.best) }),
            el("td", { text: String(r.plays) }),
            el("td", { text: String(r.clears) }),
            el("td", { text: (r.total ? Math.round((r.correct / r.total) * 100) : 0) + "%" }),
          ])
        );
      });
      table.appendChild(tbody);
      root.appendChild(el("div", { class: "panel" }, [el("h3", { text: "🎮 Per-game progress" }), table]));

      /* achievements */
      const grid = el("div", { class: "ach-grid" });
      NF.Achievements.list.forEach((a) => {
        const got = !!S.data.achievements[a.id];
        grid.appendChild(
          el("div", { class: "ach" + (got ? " unlocked" : "") }, [
            el("div", { class: "a-ico", text: got ? a.icon : "🔒" }),
            el("div", {}, [el("h4", { text: a.name }), el("p", { text: a.desc })]),
          ])
        );
      });
      root.appendChild(
        el("div", { class: "panel" }, [
          el("h3", { text: `🏅 Badges (${NF.Achievements.count()}/${NF.Achievements.list.length})` }),
          grid,
        ])
      );

      function statCell(k, v) {
        return el("div", { class: "result-cell" }, [el("div", { class: "k", text: k }), el("div", { class: "v", text: v })]);
      }
    },
  };

  NF.App = App;
  NF.Modal = Modal;

  document.addEventListener("DOMContentLoaded", () => {
    try {
      App.init();
    } catch (e) {
      console.error("[NeuroFit] boot failure", e);
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div style="position:fixed;inset:auto 12px 12px 12px;background:#2a0f16;border:1px solid #ff6b81;color:#ffd9df;padding:14px;border-radius:12px;z-index:999">
           NeuroFit failed to start: ${String(e && e.message)}
         </div>`
      );
    }
  });
})(window);
