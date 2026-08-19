/* ==========================================================================
   NeuroFit — games/math.js   "Mental Math"
   Nine problem families, a custom numpad and full keyboard support.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;

  const KINDS = [
    {
      id: "addsub", at: 1,
      gen: (rng, l) => {
        const max = Math.round(NF.Diff.ramp(l, 20, 240, 40));
        if (rng.chance(0.5)) {
          const a = rng.int(2, max), b = rng.int(2, max);
          return { text: `${a} + ${b}`, answer: a + b };
        }
        const a = rng.int(10, max + 10), b = rng.int(2, a - 1);
        return { text: `${a} − ${b}`, answer: a - b };
      },
    },
    {
      id: "mul", at: 10,
      gen: (rng, l) => {
        const hi = Math.round(NF.Diff.ramp(l, 9, 19, 50));
        const a = rng.int(2, hi), b = rng.int(2, hi);
        return { text: `${a} × ${b}`, answer: a * b };
      },
    },
    {
      id: "div", at: 18,
      gen: (rng, l) => {
        const hi = Math.round(NF.Diff.ramp(l, 9, 15, 50));
        const b = rng.int(2, hi), q = rng.int(2, hi);
        return { text: `${b * q} ÷ ${b}`, answer: q };
      },
    },
    {
      id: "precedence", at: 26,
      gen: (rng, l) => {
        const a = rng.int(2, 12), b = rng.int(2, 12), c = rng.int(2, 20);
        if (rng.chance(0.5)) return { text: `${c} + ${a} × ${b}`, answer: c + a * b };
        return { text: `${a} × ${b} − ${c}`, answer: a * b - c };
      },
    },
    {
      id: "percent", at: 36,
      gen: (rng) => {
        const p = rng.pick([5, 10, 15, 20, 25, 30, 40, 50, 60, 75]);
        const base = rng.int(2, 20) * 20;
        return { text: `${p}% of ${base}`, answer: Math.round((p / 100) * base) };
      },
    },
    {
      id: "powers", at: 46,
      gen: (rng, l) => {
        if (rng.chance(0.5)) {
          const n = rng.int(4, Math.round(NF.Diff.ramp(l, 12, 25, 60)));
          return { text: `${n}²`, answer: n * n };
        }
        const n = rng.int(2, 20);
        return { text: `√${n * n}`, answer: n };
      },
    },
    {
      id: "missing", at: 56,
      gen: (rng, l) => {
        const a = rng.int(3, 14), b = rng.int(3, 14);
        if (rng.chance(0.5)) return { text: `${a} × ? = ${a * b}`, answer: b };
        return { text: `? + ${a} = ${a + b}`, answer: b };
      },
    },
    {
      id: "negatives", at: 66,
      gen: (rng, l) => {
        const a = rng.int(2, 40), b = rng.int(a + 1, a + 60);
        if (rng.chance(0.5)) return { text: `${a} − ${b}`, answer: a - b };
        const c = rng.int(2, 12), dd = rng.int(2, 12);
        return { text: `−${c} × ${dd}`, answer: -c * dd };
      },
    },
    {
      id: "modulo", at: 76,
      gen: (rng) => {
        const m = rng.int(3, 12), q = rng.int(2, 20), r = rng.int(0, m - 1);
        return { text: `${m * q + r} mod ${m}`, answer: r };
      },
    },
    {
      id: "chain", at: 88,
      gen: (rng) => {
        const a = rng.int(2, 12), b = rng.int(2, 9), c = rng.int(2, 12), dd = rng.int(2, 9);
        return { text: `${a} × ${b} + ${c} × ${dd}`, answer: a * b + c * dd };
      },
    },
  ];

  NF.Games.register({
    id: "math",
    name: "Mental Math",
    icon: "🧮",
    category: "Numeracy",
    desc: "Rapid-fire arithmetic that grows from sums into precedence, percentages, roots, negatives and modulo.",
    unlockLevel: 1,
    base: 95,
    maxLevel: 200,
    tutorial: {
      title: "Mental Math",
      lines: [
        "Solve each problem before the bar runs out.",
        "Type on your keyboard or use the on-screen pad — <span class='kbd'>Enter</span> submits, <span class='kbd'>⌫</span> deletes.",
        "New families unlock with level: × ÷, order of operations, %, squares & roots, missing operands, negatives, modulo.",
        "Fast answers and combos multiply your score.",
      ],
    },
    rounds: (l) => clamp(6 + Math.floor(l / 9), 6, 14),
    lives: () => 3,

    round(ctx) {
      const rng = ctx.rng;
      const level = ctx.level;
      const pool = KINDS.filter((k) => level >= k.at);
      const recent = pool.slice(-3);
      const kind = rng.chance(0.55) && recent.length ? rng.pick(recent) : rng.pick(pool);
      const problem = kind.gen(rng, level);
      const time = NF.Diff.ramp(level, 22, 6.5, 90);

      let entry = "";
      const display = el("div", { class: "big-display", html: `${problem.text} <span class="op">=</span> ?` });
      const box = el("div", { class: "answer-box empty", text: "–" });

      const setEntry = (v) => {
        entry = v;
        box.textContent = entry === "" ? "–" : entry;
        box.classList.toggle("empty", entry === "");
      };

      const submit = () => {
        if (ctx.locked || entry === "" || entry === "-") return;
        const val = Number(entry);
        ctx.lockInput();
        if (val === problem.answer) {
          box.classList.add("ok");
          ctx.fxGood(box);
          ctx.tally(1, 1);
          ctx.win({ delay: 380 });
        } else {
          box.classList.add("err");
          ctx.fxBad(box);
          ctx.tally(0, 1);
          ctx.lose(`${problem.text} = ${problem.answer}`);
        }
      };

      const push = (ch) => {
        if (ctx.locked) return;
        if (entry.replace("-", "").length >= 7) return;
        NF.Audio.click();
        NF.Haptics.tap();
        setEntry(entry + ch);
      };

      const pad = el("div", { class: "numpad" });
      const keys = ["7", "8", "9", "4", "5", "6", "1", "2", "3"];
      keys.forEach((k) => pad.appendChild(el("button", { type: "button", text: k, onclick: () => push(k) })));
      pad.appendChild(el("button", {
        class: "act", type: "button", text: "±",
        onclick: () => { if (!ctx.locked) { NF.Audio.click(); setEntry(entry.startsWith("-") ? entry.slice(1) : "-" + entry); } },
      }));
      pad.appendChild(el("button", { type: "button", text: "0", onclick: () => push("0") }));
      pad.appendChild(el("button", {
        class: "act", type: "button", text: "⌫",
        onclick: () => { if (!ctx.locked) { NF.Audio.click(); setEntry(entry.slice(0, -1)); } },
      }));
      const submitBtn = el("button", { class: "btn btn-primary btn-lg", type: "button", text: "Submit", onclick: submit });

      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: NF.Diff.tier(level) }),
        el("span", { class: "mini-chip hot", text: kind.id }),
      ]));
      ctx.stage.appendChild(display);
      ctx.stage.appendChild(box);
      ctx.stage.appendChild(pad);
      ctx.stage.appendChild(submitBtn);
      ctx.prompt(`Problem <b>${ctx.round}</b> of ${ctx.rounds}`);
      ctx.setTimer(time);

      ctx.onKey((e) => {
        if (e.key >= "0" && e.key <= "9") { push(e.key); e.preventDefault(); }
        else if (e.key === "Backspace") { setEntry(entry.slice(0, -1)); e.preventDefault(); }
        else if (e.key === "Enter") { submit(); e.preventDefault(); }
        else if (e.key === "-" && entry === "") { setEntry("-"); e.preventDefault(); }
      });
    },
  });
})(window);
