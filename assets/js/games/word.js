/* ==========================================================================
   NeuroFit — games/word.js   "Word Forge"
   Verbal fluency: unscramble the letters using a clue. Word length and
   time pressure scale; hints fade away at higher levels.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;

  const BANK = {
    4: [
      ["MIND", "where thoughts live"], ["LOGIC", null], ["CALM", "opposite of agitated"],
      ["FOCUS", null], ["IDEA", "a sudden thought"], ["RECALL", null], ["PACE", "rate of movement"],
      ["GRID", "rows and columns"], ["SPAN", "how far it reaches"], ["TASK", "a job to do"],
      ["CLUE", "a helpful hint"], ["RISK", "chance of loss"], ["NODE", "point in a network"],
      ["SCAN", "look over quickly"], ["WISE", "showing good judgement"],
    ],
    5: [
      ["BRAIN", "the organ you're training"], ["ALERT", "watchful and ready"], ["SHARP", "keen or acute"],
      ["TEMPO", "speed of a rhythm"], ["SKILL", "learned ability"], ["DRILL", "repeated practice"],
      ["NERVE", "signal carrier in the body"], ["SOLVE", "find the answer"],
      ["QUICK", "fast"], ["THINK", "use your head"], ["TRACE", "follow the path of"],
      ["DIGIT", "single number"], ["ORDER", "correct sequence"], ["LEARN", "acquire knowledge"],
      ["PRIME", "divisible only by 1 and itself"],
    ],
    6: [
      ["MEMORY", "what you recall"], ["PUZZLE", "problem to solve"], ["REFLEX", "automatic reaction"],
      ["SIGNAL", "a transmitted cue"], ["ENERGY", "capacity to do work"], ["MENTAL", "of the mind"],
      ["PATTERN", null], ["NEURON", "brain cell"], ["INSIGHT", null], ["SEQUEL", "what follows"],
      ["SILENT", "making no sound"], ["MATRIX", "grid of values"], ["SYMBOL", "a meaningful mark"],
      ["ATTEND", "pay attention to"], ["RECALL", "bring back to mind"],
    ],
    7: [
      ["PATTERN", "repeating arrangement"], ["INSIGHT", "sudden understanding"], ["CORTEX", null],
      ["BALANCE", "state of equilibrium"], ["JOURNEY", "a long trip"], ["PROBLEM", "needs a solution"],
      ["CAPTURE", "take hold of"], ["MEASURE", "determine the size of"],
      ["IMAGINE", "form a mental picture"], ["CONNECT", "join together"],
      ["PRECISE", "exact"], ["RESOLVE", "settle firmly"], ["NETWORK", "linked system"],
      ["SPATIAL", "relating to space"], ["ANALYSE", "examine in detail"],
    ],
    8: [
      ["REASONING", null], ["STRATEGY", "a plan of action"], ["ATTENTION", null],
      ["COGNITIVE", null], ["SEQUENCE", "ordered series"], ["ACCURACY", "freedom from error"],
      ["INTUITION", null], ["RESPONSE", "an answer or reaction"], ["ROTATION", "turning motion"],
      ["SYNAPSES", "gaps between neurons"], ["ABSTRACT", "not concrete"],
      ["DECISION", "a made-up mind"], ["ENDURANCE", null], ["PRACTICE", "repeated training"],
      ["VELOCITY", "speed with direction"],
    ],
    9: [
      ["ATTENTION", "mental focus"], ["COGNITIVE", "relating to thinking"], ["REASONING", "logical thought"],
      ["INTUITION", "knowing without proof"], ["PERCEIVED", "noticed or sensed"],
      ["RECOLLECT", "remember"], ["PROCESSING", null], ["DISCIPLINE", null],
      ["INHIBITION", null], ["AUTOMATIC", "without conscious effort"],
      ["EXECUTIVE", "top-level control"], ["PLASTICITY", null],
    ],
  };

  // Normalise: drop entries whose length doesn't match their bucket.
  Object.keys(BANK).forEach((k) => {
    BANK[k] = BANK[k].filter(([w]) => w.length === Number(k)).map(([w, clue]) => ({ w, clue: clue || "brain-training term" }));
  });

  function difficulty(level) {
    const len = level < 7 ? 4 : level < 15 ? 5 : level < 25 ? 6 : level < 39 ? 7 : level < 56 ? 8 : 9;
    return {
      len: BANK[len] && BANK[len].length ? len : 6,
      time: NF.Diff.ramp(level, 40, 15, 80),
      showClue: level < 45,
      freeLetter: level < 12,
    };
  }

  NF.Games.register({
    id: "word",
    name: "Word Forge",
    icon: "🔤",
    category: "Verbal",
    desc: "Rebuild scrambled words from a clue — letter counts climb from four to nine as the clues dry up.",
    unlockLevel: 2,
    base: 140,
    maxLevel: 200,
    tutorial: {
      title: "Word Forge",
      lines: [
        "Tap the letter tiles (or type) to spell the hidden word.",
        "<span class='kbd'>Backspace</span> removes the last letter, <span class='kbd'>Enter</span> submits.",
        "The clue disappears from level 45 — pure anagram solving after that.",
        "Longer words are worth more, and speed still multiplies your score.",
      ],
    },
    rounds: (l) => clamp(4 + Math.floor(l / 16), 4, 7),
    lives: () => 3,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;
      const entry = rng.pick(BANK[d.len]);
      const word = entry.w;

      let letters = rng.shuffle(word.split(""));
      let guard = 0;
      while (letters.join("") === word && guard++ < 8) letters = rng.shuffle(letters);

      const slots = el("div", { class: "word-slots" });
      const slotEls = word.split("").map((_, i) => el("div", { class: "word-slot", text: "" }));
      slotEls.forEach((s) => slots.appendChild(s));

      const rack = el("div", { class: "letter-rack" });
      const tiles = letters.map((ch, i) => {
        const t = el("button", { class: "letter-tile", type: "button", text: ch });
        t.addEventListener("click", () => place(i));
        rack.appendChild(t);
        return t;
      });

      const placed = []; // { tileIndex, char }

      const render = () => {
        slotEls.forEach((s, i) => {
          const p = placed[i];
          s.textContent = p ? p.char : "";
          s.classList.toggle("filled", !!p);
        });
        tiles.forEach((t, i) => t.classList.toggle("used", placed.some((p) => p && p.tileIndex === i)));
      };

      function place(tileIndex) {
        if (ctx.locked) return;
        if (placed.some((p) => p && p.tileIndex === tileIndex)) return;
        if (placed.length >= word.length) return;
        placed.push({ tileIndex, char: letters[tileIndex] });
        NF.Audio.click();
        NF.Haptics.tap();
        render();
        if (placed.length === word.length) ctx.after(180, check);
      }

      function typeChar(ch) {
        const idx = letters.findIndex((l, i) => l === ch && !placed.some((p) => p && p.tileIndex === i));
        if (idx >= 0) place(idx);
      }

      function back() {
        if (ctx.locked || !placed.length) return;
        placed.pop();
        NF.Audio.tick();
        render();
      }

      function check() {
        const guess = placed.map((p) => p.char).join("");
        ctx.lockInput();
        if (guess === word) {
          slotEls.forEach((s) => { s.style.borderColor = "var(--good)"; s.style.background = "var(--good-soft)"; });
          ctx.fxGood(slots);
          ctx.tally(1, 1);
          ctx.win({ quality: 0.8 + d.len * 0.06 });
        } else {
          slotEls.forEach((s) => { s.style.borderColor = "var(--bad)"; });
          NF.Fx.shake(slots);
          ctx.fxBad(null);
          ctx.tally(0, 1);
          ctx.lose(`It was ${word}`);
        }
      }

      if (d.freeLetter) {
        const firstIdx = letters.findIndex((l) => l === word[0]);
        if (firstIdx >= 0) place(firstIdx);
      }

      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: `${word.length} letters` }),
        d.showClue ? el("span", { class: "mini-chip hot", text: entry.clue }) : el("span", { class: "mini-chip", text: "no clue" }),
      ]));
      ctx.stage.appendChild(slots);
      ctx.stage.appendChild(rack);
      ctx.stage.appendChild(el("div", { class: "row-inline" }, [
        el("button", { class: "btn", type: "button", text: "⌫ Undo", onclick: back }),
        el("button", { class: "btn btn-ghost", type: "button", text: "🔀 Shuffle", onclick: () => {
          if (ctx.locked) return;
          const order = rng.shuffle(tiles.slice());
          const frag = document.createDocumentFragment();
          order.forEach((t) => frag.appendChild(t));
          rack.appendChild(frag);
          NF.Audio.tick();
        } }),
      ]));
      ctx.prompt("Unscramble the word");
      ctx.setTimer(d.time);
      render();

      ctx.onKey((e) => {
        const k = e.key.toUpperCase();
        if (k.length === 1 && k >= "A" && k <= "Z") { typeChar(k); e.preventDefault(); }
        else if (e.key === "Backspace") { back(); e.preventDefault(); }
        else if (e.key === "Enter" && placed.length === word.length) { check(); e.preventDefault(); }
      });
    },
  });
})(window);
