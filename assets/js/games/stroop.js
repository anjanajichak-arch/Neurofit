/* ==========================================================================
   NeuroFit — games/stroop.js   "Stroop Rush"
   Inhibition under time pressure: ink rule → switching rules → mismatch rule.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;

  const COLORS = [
    { name: "RED", css: "#ff5d6c" },
    { name: "BLUE", css: "#4d8dff" },
    { name: "GREEN", css: "#31d68f" },
    { name: "YELLOW", css: "#ffd45c" },
    { name: "PURPLE", css: "#b06bff" },
    { name: "ORANGE", css: "#ff9a3d" },
    { name: "PINK", css: "#ff7ad1" },
    { name: "CYAN", css: "#3fe0e0" },
  ];

  function difficulty(level) {
    return {
      palette: level < 6 ? 3 : level < 14 ? 4 : level < 26 ? 5 : level < 40 ? 6 : 8,
      time: NF.Diff.ramp(level, 4.2, 1.25, 80),
      incongruent: NF.Diff.ramp(level, 0.55, 0.95, 50),
      switching: level >= 12,
      mismatch: level >= 24,
      hideRuleEarly: level >= 34,
    };
  }

  NF.Games.register({
    id: "stroop",
    name: "Stroop Rush",
    icon: "🎨",
    category: "Focus",
    desc: "Beat the interference: answer the ink, then the word, then the colour that appears in neither.",
    unlockLevel: 2,
    base: 85,
    maxLevel: 200,
    tutorial: {
      title: "Stroop Rush",
      lines: [
        "Default rule: pick the <b>ink colour</b>, not what the word says.",
        "From level 12 the rule flips between <b>INK</b> and <b>WORD</b> — read the banner every trial.",
        "From level 24 the <b>MISMATCH</b> rule appears: choose the colour that is neither the ink nor the word.",
        "From level 34 the banner disappears after a moment — remember it.",
      ],
    },
    rounds: (l) => clamp(6 + Math.floor(l / 7), 6, 16),
    lives: () => 3,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;
      const palette = COLORS.slice(0, d.palette);

      const ink = rng.pick(palette);
      let word = ink;
      if (rng.chance(d.incongruent)) {
        const others = palette.filter((c) => c !== ink);
        word = rng.pick(others);
      }

      let rule = "INK";
      if (d.mismatch && rng.chance(0.25)) rule = "MISMATCH";
      else if (d.switching && rng.chance(0.42)) rule = "WORD";

      let answer;
      if (rule === "INK") answer = ink;
      else if (rule === "WORD") answer = word;
      else {
        const pool = palette.filter((c) => c !== ink && c !== word);
        answer = rng.pick(pool.length ? pool : palette.filter((c) => c !== ink));
      }

      const banner = el("div", {
        class: "rule-banner" + (rule !== "INK" ? " alt" : ""),
        text: rule === "INK" ? "Pick the INK colour" : rule === "WORD" ? "Pick the WORD" : "Pick the MISSING colour",
      });
      const wordEl = el("div", { class: "stroop-word", text: word.name, style: { color: ink.css } });

      const buttons = el("div", { class: "color-opts" });
      const shuffled = rng.shuffle(palette);
      shuffled.forEach((c, i) => {
        const b = el("button", {
          class: "color-opt",
          type: "button",
          text: c.name,
          style: { color: "var(--text)", borderColor: "rgba(255,255,255,.16)" },
        });
        b.addEventListener("click", () => choose(c, b));
        buttons.appendChild(b);
      });

      ctx.stage.appendChild(banner);
      ctx.stage.appendChild(wordEl);
      ctx.stage.appendChild(buttons);
      ctx.prompt(`Trial <b>${ctx.round}</b>/${ctx.rounds} · ${NF.Diff.tier(ctx.level)}`);
      ctx.setTimer(d.time);

      if (d.hideRuleEarly) {
        ctx.after(700, () => {
          banner.style.opacity = "0.14";
          banner.textContent = "rule hidden";
        });
      }

      const t0 = ctx.now();

      function choose(c, btn) {
        if (ctx.locked) return;
        ctx.lockInput();
        ctx.reaction(ctx.now() - t0);
        Array.from(buttons.children).forEach((b) => (b.disabled = true));
        if (c === answer) {
          btn.style.background = "rgba(47,214,163,.22)";
          btn.style.borderColor = "var(--good)";
          ctx.fxGood(btn);
          ctx.tally(1, 1);
          ctx.win({ delay: 300 });
        } else {
          btn.style.background = "rgba(255,107,129,.2)";
          btn.style.borderColor = "var(--bad)";
          const right = Array.from(buttons.children)[shuffled.indexOf(answer)];
          if (right) { right.style.borderColor = "var(--good)"; right.style.background = "rgba(47,214,163,.16)"; }
          ctx.fxBad(btn);
          ctx.tally(0, 1);
          ctx.lose(`Rule was ${rule} → ${answer.name}`);
        }
      }

      ctx.onKey((e) => {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= shuffled.length) {
          const btn = buttons.children[n - 1];
          if (btn && !btn.disabled) btn.click();
        }
      });
    },
  });
})(window);
