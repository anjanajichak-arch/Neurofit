/* ==========================================================================
   NeuroFit — games/echo.js   "Sequence Echo"
   Simon-style tonal memory: forward → reverse → audio-only pads.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;
  const UI = NF.GameUI;

  const PAD_HUES = [0, 40, 90, 140, 190, 230, 270, 310, 340];

  function difficulty(level) {
    const pads = level < 10 ? 4 : level < 25 ? 6 : 9;
    return {
      pads,
      cols: pads === 4 ? 2 : 3,
      startLen: clamp(2 + Math.floor(level / 4), 2, 9),
      speed: Math.round(NF.Diff.ramp(level, 580, 230, 70)),
      reverse: level >= 15 && level < 30 ? true : level >= 30 ? false : false,
      mode: level >= 40 ? "audio" : level >= 15 ? "reverse" : "forward",
      answerTime: (len) => 3 + len * NF.Diff.ramp(level, 1.6, 0.9, 70),
    };
  }

  NF.Games.register({
    id: "echo",
    name: "Sequence Echo",
    icon: "🎼",
    category: "Memory",
    desc: "Repeat growing tone sequences. Later: play them backwards, then by ear alone.",
    unlockLevel: 1,
    base: 120,
    maxLevel: 200,
    tutorial: {
      title: "Sequence Echo",
      lines: [
        "Each pad has its own tone. Repeat the sequence exactly.",
        "The sequence grows by one every round.",
        "From level 15 you must echo it <b>backwards</b>.",
        "From level 40 the pads stay dark — <b>listen</b> and match the pitch.",
      ],
    },
    rounds: (l) => clamp(3 + Math.floor(l / 18), 3, 6),
    lives: (l) => (l < 20 ? 3 : 2),

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;
      const len = d.startLen + (ctx.round - 1);
      const seq = [];
      for (let i = 0; i < len; i++) {
        let v = rng.int(0, d.pads - 1);
        if (i > 0 && v === seq[i - 1] && rng.chance(0.7)) v = (v + 1) % d.pads;
        seq.push(v);
      }
      const answerSeq = d.mode === "reverse" ? seq.slice().reverse() : seq;

      const rows = Math.ceil(d.pads / d.cols);
      const size = UI.cellSize(d.cols, { max: 108, min: 60, maxWidth: 400 });
      const boardEl = UI.board(d.cols, rows, size, 12);
      const pads = [];
      for (let i = 0; i < d.pads; i++) {
        const p = UI.tile("", { "aria-label": `pad ${i + 1}` });
        p.style.background = `hsl(${PAD_HUES[i]} 62% 26%)`;
        p.style.borderColor = `hsl(${PAD_HUES[i]} 62% 40%)`;
        p.dataset.hue = PAD_HUES[i];
        p.disabled = true;
        p.addEventListener("click", () => press(i, p));
        pads.push(p);
        boardEl.appendChild(p);
      }

      const chips = el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: `${len} tones` }),
        el("span", { class: "mini-chip hot", text: d.mode === "reverse" ? "reverse" : d.mode === "audio" ? "by ear" : "forward" }),
      ]);
      ctx.stage.appendChild(chips);
      ctx.stage.appendChild(boardEl);
      ctx.prompt("Listen…");

      const lightPad = (i, dur) => {
        const p = pads[i];
        if (d.mode !== "audio") {
          p.style.background = `hsl(${PAD_HUES[i]} 90% 62%)`;
          p.style.boxShadow = `0 0 30px hsl(${PAD_HUES[i]} 90% 55% / .7)`;
          p.style.transform = "scale(1.06)";
        } else {
          p.style.boxShadow = "inset 0 0 0 2px rgba(255,255,255,.12)";
        }
        NF.Audio.pad(i);
        ctx.after(dur, () => {
          p.style.background = `hsl(${PAD_HUES[i]} 62% 26%)`;
          p.style.boxShadow = "";
          p.style.transform = "";
        });
      };

      /* -------------------------------------------------- playback */
      let step = 0;
      const playNext = () => {
        if (step >= seq.length) {
          ctx.after(300, beginAnswer);
          return;
        }
        lightPad(seq[step], Math.max(120, d.speed * 0.62));
        step++;
        ctx.after(d.speed, playNext);
      };
      ctx.after(620, playNext);

      /* ---------------------------------------------------- answer */
      let cursor = 0;
      let active = false;

      function beginAnswer() {
        active = true;
        pads.forEach((p) => (p.disabled = false));
        ctx.prompt(
          d.mode === "reverse"
            ? "Now echo it <b>backwards</b>"
            : d.mode === "audio"
            ? "Match the tones you heard"
            : "Your turn — echo the sequence"
        );
        ctx.setTimer(d.answerTime(len));
        ctx.onKey((e) => {
          const num = parseInt(e.key, 10);
          if (num >= 1 && num <= d.pads) press(num - 1, pads[num - 1]);
        });
      }

      function press(i, p) {
        if (!active || ctx.locked) return;
        lightPad(i, 180);
        NF.Haptics.tap();
        if (i === answerSeq[cursor]) {
          cursor++;
          ctx.tally(1, 1);
          if (cursor >= answerSeq.length) {
            active = false;
            ctx.lockInput();
            pads.forEach((x) => (x.disabled = true));
            ctx.fxGood(boardEl);
            ctx.win({ quality: 1 + (d.mode === "audio" ? 0.25 : d.mode === "reverse" ? 0.12 : 0) });
          }
        } else {
          active = false;
          ctx.lockInput();
          ctx.tally(0, 1);
          pads.forEach((x) => (x.disabled = true));
          p.classList.add("bad");
          pads[answerSeq[cursor]].classList.add("hint");
          ctx.lose(`Wrong pad at step ${cursor + 1}`);
        }
      }
    },
  });
})(window);
