/* ==========================================================================
   NeuroFit — games/logic.js   "Pattern Logic"
   Sequence induction with 15 rule families that unlock as you climb.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;
  const UI = NF.GameUI;

  const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
  const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const digitSum = (n) => String(Math.abs(n)).split("").reduce((a, c) => a + (+c), 0);

  /* Each generator returns { values:[...], rule:"label" } of length `len`. */
  const RULES = [
    {
      id: "arithmetic", at: 1, label: "add a constant",
      gen: (rng, len) => {
        const start = rng.int(1, 30), step = rng.int(2, 12) * (rng.chance(0.2) ? -1 : 1);
        return { values: Array.from({ length: len }, (_, i) => start + step * i), rule: `${step > 0 ? "+" : "−"}${Math.abs(step)} each step` };
      },
    },
    {
      id: "geometric", at: 4, label: "multiply",
      gen: (rng, len) => {
        const start = rng.int(1, 6), r = rng.int(2, 4);
        return { values: Array.from({ length: len }, (_, i) => start * Math.pow(r, i)), rule: `×${r} each step` };
      },
    },
    {
      id: "alternating", at: 8, label: "alternating steps",
      gen: (rng, len) => {
        const start = rng.int(4, 40), a = rng.int(3, 14), b = rng.int(1, 9);
        const out = [start];
        for (let i = 1; i < len; i++) out.push(out[i - 1] + (i % 2 ? a : -b));
        return { values: out, rule: `+${a} then −${b}` };
      },
    },
    {
      id: "fibonacci", at: 12, label: "sum of previous two",
      gen: (rng, len) => {
        const out = [rng.int(1, 8), rng.int(2, 12)];
        for (let i = 2; i < len; i++) out.push(out[i - 1] + out[i - 2]);
        return { values: out, rule: "each term = sum of the two before" };
      },
    },
    {
      id: "squares", at: 16, label: "square numbers",
      gen: (rng, len) => {
        const s = rng.int(1, 7), off = rng.chance(0.5) ? rng.int(1, 5) : 0;
        return { values: Array.from({ length: len }, (_, i) => Math.pow(s + i, 2) + off), rule: off ? `n² + ${off}` : "perfect squares" };
      },
    },
    {
      id: "accel", at: 20, label: "growing difference",
      gen: (rng, len) => {
        const start = rng.int(2, 15), d0 = rng.int(1, 6), acc = rng.int(1, 5);
        const out = [start];
        let d = d0;
        for (let i = 1; i < len; i++) { out.push(out[i - 1] + d); d += acc; }
        return { values: out, rule: `difference grows by ${acc}` };
      },
    },
    {
      id: "interleaved", at: 24, label: "two woven sequences",
      gen: (rng, len) => {
        const a0 = rng.int(1, 15), da = rng.int(2, 9);
        const b0 = rng.int(20, 60), db = rng.int(2, 9);
        const out = [];
        for (let i = 0; i < len; i++) out.push(i % 2 === 0 ? a0 + da * (i / 2) : b0 - db * ((i - 1) / 2));
        return { values: out.map(Math.round), rule: "two sequences interleaved" };
      },
    },
    {
      id: "triangular", at: 28, label: "triangular numbers",
      gen: (rng, len) => {
        const s = rng.int(1, 6);
        return { values: Array.from({ length: len }, (_, i) => ((s + i) * (s + i + 1)) / 2), rule: "triangular numbers" };
      },
    },
    {
      id: "primes", at: 32, label: "primes",
      gen: (rng, len) => {
        const i0 = rng.int(0, PRIMES.length - len - 1);
        const skip = rng.chance(0.35) ? 2 : 1;
        const out = [];
        for (let i = 0; i < len; i++) out.push(PRIMES[Math.min(PRIMES.length - 1, i0 + i * skip)]);
        return { values: out, rule: skip === 1 ? "consecutive primes" : "every 2nd prime" };
      },
    },
    {
      id: "cubes", at: 36, label: "cubes",
      gen: (rng, len) => {
        const s = rng.int(1, 5);
        return { values: Array.from({ length: len }, (_, i) => Math.pow(s + i, 3)), rule: "perfect cubes" };
      },
    },
    {
      id: "digitsum", at: 40, label: "digit sum step",
      gen: (rng, len) => {
        const out = [rng.int(12, 60)];
        for (let i = 1; i < len; i++) out.push(out[i - 1] + digitSum(out[i - 1]));
        return { values: out, rule: "add the digit sum of the previous term" };
      },
    },
    {
      id: "modular", at: 44, label: "modular cycle",
      gen: (rng, len) => {
        const m = rng.pick([7, 9, 11, 12]), step = rng.int(2, m - 1), s = rng.int(0, m - 1);
        return { values: Array.from({ length: len }, (_, i) => (s + step * i) % m), rule: `+${step} (mod ${m})` };
      },
    },
    {
      id: "letters", at: 48, label: "letter ladder",
      gen: (rng, len) => {
        const s = rng.int(0, 10), step = rng.int(2, 5);
        return { values: Array.from({ length: len }, (_, i) => ALPHA[(s + step * i) % 26]), rule: `skip ${step - 1} letter(s)`, letters: true };
      },
    },
    {
      id: "powerplus", at: 52, label: "powers with offset",
      gen: (rng, len) => {
        const b = rng.pick([2, 3]), c = rng.int(1, 9);
        return { values: Array.from({ length: len }, (_, i) => Math.pow(b, i + 1) + c), rule: `${b}ⁿ + ${c}` };
      },
    },
    {
      id: "hybrid", at: 56, label: "multiply then add",
      gen: (rng, len) => {
        const m = rng.int(2, 3), a = rng.int(1, 7), s = rng.int(1, 6);
        const out = [s];
        for (let i = 1; i < len; i++) out.push(out[i - 1] * m + a);
        return { values: out, rule: `×${m} then +${a}` };
      },
    },
  ];

  function difficulty(level) {
    return {
      pool: RULES.filter((r) => level >= r.at),
      len: level < 30 ? 5 : 6,
      opts: level < 15 ? 4 : level < 35 ? 5 : 6,
      hideMiddle: level >= 18,
      time: NF.Diff.ramp(level, 24, 8, 80),
      showRule: level < 10,
    };
  }

  NF.Games.register({
    id: "logic",
    name: "Pattern Logic",
    icon: "🔺",
    category: "Reasoning",
    desc: "Crack the hidden rule behind a sequence — 15 rule families, from simple steps to modular and hybrid growth.",
    unlockLevel: 1,
    base: 130,
    maxLevel: 200,
    tutorial: {
      title: "Pattern Logic",
      lines: [
        "Work out the rule connecting the numbers and pick the missing term.",
        "New rule families unlock every few levels (primes, cubes, modular cycles, letter ladders…).",
        "From level 18 the gap can appear <b>anywhere</b> in the sequence.",
        "Keys <span class='kbd'>1</span>–<span class='kbd'>6</span> select answers.",
      ],
    },
    rounds: (l) => clamp(4 + Math.floor(l / 12), 4, 8),
    lives: () => 3,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;

      // Prefer recently unlocked families so higher levels really feel harder.
      const pool = d.pool;
      const recent = pool.slice(-4);
      const rule = rng.chance(0.6) && recent.length ? rng.pick(recent) : rng.pick(pool);

      let g;
      let guard = 0;
      do {
        g = rule.gen(rng, d.len);
        guard++;
      } while (guard < 12 && (g.values.some((v) => typeof v === "number" && (!isFinite(v) || Math.abs(v) > 999999))));

      const hideIdx = d.hideMiddle && rng.chance(0.55) ? rng.int(2, d.len - 2) : d.len - 1;
      const answer = g.values[hideIdx];

      let optionValues;
      if (g.letters) {
        const pool2 = ALPHA.split("").filter((c) => c !== answer);
        optionValues = rng.shuffle([answer].concat(rng.shuffle(pool2).slice(0, d.opts - 1)));
      } else {
        const spread = Math.max(3, Math.round(Math.abs(answer) * 0.22) + 3);
        optionValues = rng.shuffle([answer].concat(UI.distractors(answer, d.opts - 1, rng, spread)));
      }

      /* ------------------------------------------------------------ ui */
      const row = el("div", { class: "seq-row" });
      g.values.forEach((v, i) => {
        const item = el("div", {
          class: "seq-item" + (i === hideIdx ? " q" : ""),
          style: { animationDelay: i * 55 + "ms" },
          text: i === hideIdx ? "?" : String(v),
        });
        row.appendChild(item);
      });

      const opts = UI.options(optionValues, (val, btn) => {
        ctx.lockInput();
        UI.markOptions(opts, optionValues, val, answer);
        if (val === answer) {
          ctx.fxGood(btn);
          ctx.tally(1, 1);
          ctx.win({});
        } else {
          ctx.fxBad(btn);
          ctx.tally(0, 1);
          ctx.note(rule.id);
          ctx.lose(`It was ${answer} — ${g.rule}`);
        }
      });

      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: NF.Diff.tier(ctx.level) }),
        d.showRule ? el("span", { class: "mini-chip hot", text: rule.label }) : null,
        el("span", { class: "mini-chip", text: `${d.opts} options` }),
      ]));
      ctx.stage.appendChild(row);
      ctx.stage.appendChild(opts);
      ctx.prompt("Which value completes the sequence?");
      ctx.setTimer(d.time);
      ctx.onKey((e) => {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= optionValues.length) opts.pick(n - 1);
      });
    },
  });
})(window);
