/* ==========================================================================
   NeuroFit — games/nback.js   "Dual N-Back"
   The heavyweight working-memory drill: position stream, then a second
   letter stream, with N growing from 1 to 5.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;
  const UI = NF.GameUI;

  const LETTERS = ["C", "H", "K", "L", "Q", "R", "S", "T"];

  function difficulty(level) {
    const n = level < 5 ? 1 : level < 13 ? 2 : level < 21 ? 3 : level < 35 ? 4 : 5;
    return {
      n,
      dual: level >= 7,
      trials: clamp(12 + n * 2 + Math.floor(level / 6), 14, 34),
      isi: Math.round(NF.Diff.ramp(level, 2900, 1650, 60)),
      show: Math.round(NF.Diff.ramp(level, 900, 520, 60)),
      threshold: level < 10 ? 0.65 : level < 30 ? 0.72 : 0.8,
      rate: 0.3,
    };
  }

  NF.Games.register({
    id: "nback",
    name: "Dual N-Back",
    icon: "🧠",
    category: "Working Memory",
    desc: "Track a stream of positions — and later letters — and flag anything that repeats N steps back.",
    unlockLevel: 3,
    base: 240,
    maxLevel: 200,
    tutorial: {
      title: "Dual N-Back",
      lines: [
        "A square lights up each beat. Press <b>Position</b> when it matches the one <b>N steps back</b>.",
        "From level 7 a letter plays too — press <b>Letter</b> for letter matches (both can be true at once).",
        "Keys: <span class='kbd'>A</span> = position, <span class='kbd'>L</span> = letter.",
        "You need to beat the accuracy threshold shown on screen to clear the block.",
      ],
    },
    rounds: (l) => (l < 20 ? 1 : 2),
    lives: () => 2,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;

      /* ------------------------------------------------ trial sequence */
      const trials = [];
      for (let i = 0; i < d.trials; i++) {
        let pos = rng.int(0, 8);
        let letter = rng.pick(LETTERS);
        if (i >= d.n) {
          if (rng.chance(d.rate)) pos = trials[i - d.n].pos;
          else if (pos === trials[i - d.n].pos) pos = (pos + rng.int(1, 8)) % 9;
          if (d.dual) {
            if (rng.chance(d.rate)) letter = trials[i - d.n].letter;
            else if (letter === trials[i - d.n].letter) letter = LETTERS[(LETTERS.indexOf(letter) + 1) % LETTERS.length];
          }
        }
        trials.push({
          pos,
          letter,
          posMatch: i >= d.n && pos === trials[i - d.n].pos,
          letMatch: d.dual && i >= d.n && letter === trials[i - d.n].letter,
        });
      }

      /* ---------------------------------------------------------- view */
      const size = UI.cellSize(3, { max: 96, min: 58, maxWidth: 340 });
      const boardEl = UI.board(3, 3, size, 10);
      const cells = [];
      for (let i = 0; i < 9; i++) {
        const c = UI.tile("");
        c.disabled = true;
        c.classList.add("dead");
        c.style.opacity = "1";
        cells.push(c);
        boardEl.appendChild(c);
      }

      const letterEl = el("div", { class: "nback-letter", text: d.dual ? "—" : "" });
      const trace = el("div", { class: "nback-trace" });
      trials.forEach(() => trace.appendChild(el("i")));

      const posBtn = el("button", { class: "nb-btn", type: "button" }, [
        el("span", { text: "Position match" }),
        el("small", { text: "key A" }),
      ]);
      const letBtn = el("button", { class: "nb-btn", type: "button" }, [
        el("span", { text: "Letter match" }),
        el("small", { text: "key L" }),
      ]);
      const actions = el("div", { class: "nback-actions" }, d.dual ? [posBtn, letBtn] : [posBtn]);

      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip hot", text: `${d.n}-back` }),
        el("span", { class: "mini-chip", text: d.dual ? "dual stream" : "position only" }),
        el("span", { class: "mini-chip", text: `${Math.round(d.threshold * 100)}% to pass` }),
      ]));
      ctx.stage.appendChild(el("div", { class: "nback-wrap" }, [boardEl, letterEl, actions, trace]));
      ctx.prompt(`Flag anything repeating <b>${d.n}</b> step${d.n > 1 ? "s" : ""} back`);

      /* -------------------------------------------------------- engine */
      let i = -1;
      let respPos = false;
      let respLet = false;
      let hits = 0, misses = 0, falseAlarms = 0, opportunities = 0, correctRejections = 0;

      const flag = (which) => {
        if (i < 0 || i >= trials.length || ctx.locked) return;
        const t = trials[i];
        if (which === "pos") {
          if (respPos) return;
          respPos = true;
          const ok = t.posMatch;
          posBtn.classList.add(ok ? "hit" : "miss");
          ok ? NF.Audio.good() : NF.Audio.bad();
        } else {
          if (respLet) return;
          respLet = true;
          const ok = t.letMatch;
          letBtn.classList.add(ok ? "hit" : "miss");
          ok ? NF.Audio.good() : NF.Audio.bad();
        }
        NF.Haptics.tap();
      };

      posBtn.addEventListener("click", () => flag("pos"));
      letBtn.addEventListener("click", () => flag("let"));
      ctx.onKey((e) => {
        const k = e.key.toLowerCase();
        if (k === "a") flag("pos");
        if (k === "l" && d.dual) flag("let");
      });

      const scoreTrial = (t, idx) => {
        if (idx < d.n) return;
        const dot = trace.children[idx];
        let good = true;
        // position stream
        opportunities++;
        if (t.posMatch && respPos) hits++;
        else if (t.posMatch && !respPos) { misses++; good = false; }
        else if (!t.posMatch && respPos) { falseAlarms++; good = false; }
        else correctRejections++;
        // letter stream
        if (d.dual) {
          opportunities++;
          if (t.letMatch && respLet) hits++;
          else if (t.letMatch && !respLet) { misses++; good = false; }
          else if (!t.letMatch && respLet) { falseAlarms++; good = false; }
          else correctRejections++;
        }
        if (dot) dot.className = good ? "ok" : "no";
      };

      const nextTrial = () => {
        if (i >= 0) {
          scoreTrial(trials[i], i);
          posBtn.classList.remove("hit", "miss");
          letBtn.classList.remove("hit", "miss");
        }
        i++;
        if (i >= trials.length) { finish(); return; }
        respPos = false;
        respLet = false;
        const t = trials[i];
        const dot = trace.children[i];
        if (dot && !dot.className) dot.className = "done";

        const cell = cells[t.pos];
        cell.classList.add("lit");
        if (d.dual) {
          letterEl.textContent = t.letter;
          NF.Audio.letter(t.letter);
        } else NF.Audio.click();

        ctx.after(d.show, () => {
          cell.classList.remove("lit");
          if (d.dual) letterEl.textContent = "·";
        });
        ctx.after(d.isi, nextTrial);
      };

      function finish() {
        ctx.lockInput();
        const acc = opportunities ? (hits + correctRejections) / opportunities : 0;
        ctx.tally(hits + correctRejections, opportunities);
        const pct = Math.round(acc * 100);
        const passed = acc >= d.threshold;
        ctx.prompt(`Accuracy <b>${pct}%</b> · ${hits} hits · ${misses} misses · ${falseAlarms} false alarms`);
        if (passed) {
          const quality = 0.7 + (acc - d.threshold) / Math.max(0.001, 1 - d.threshold) * 0.9;
          ctx.fxGood(boardEl);
          ctx.win({ quality: quality * (1 + d.n * 0.15), delay: 1100 });
        } else {
          ctx.lose(`${pct}% — needed ${Math.round(d.threshold * 100)}%`, { delay: 1400, advance: true });
        }
      }

      ctx.setTimer((d.trials * d.isi) / 1000 + 1.4, { silent: true, onEnd: () => {} });
      ctx.after(900, nextTrial);
    },
  });
})(window);
