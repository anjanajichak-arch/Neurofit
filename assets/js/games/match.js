/* ==========================================================================
   NeuroFit — games/match.js   "Memory Match"
   Pair matching that turns nasty: shrinking preview, triples, and cards
   that swap places behind your back.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;
  const UI = NF.GameUI;

  const SYMBOLS = Array.from("🍎🚀🌙⭐🔥💎🎧🐙🦊🍀🎲🧊🌵🐳🍕🎯🪐🦉🧩🥁🍋🐝🪁🛸🎸🧿🍄🐬");

  function difficulty(level) {
    const groups = level >= 30 && level % 3 === 0 ? 3 : 2; // triple-match rounds
    const pairs = clamp(3 + Math.floor(level / 2.2), 3, groups === 3 ? 8 : 15);
    return {
      groups,
      pairs,
      cards: pairs * groups,
      preview: Math.round(NF.Diff.ramp(level, 2600, 300, 40)),
      time: pairs * groups * NF.Diff.ramp(level, 2.6, 1.15, 70) + 4,
      swap: level >= 22 ? clamp(4 - Math.floor(level / 40), 2, 4) : 0, // swap after N mismatches
      fog: level >= 50, // matched cards fade out entirely (harder to anchor)
    };
  }

  function gridFor(count) {
    let cols = Math.ceil(Math.sqrt(count));
    while (count % cols !== 0 && cols < count) cols++;
    if (cols > 6) cols = 6;
    const rows = Math.ceil(count / cols);
    return { cols, rows };
  }

  NF.Games.register({
    id: "match",
    name: "Memory Match",
    icon: "🃏",
    category: "Memory",
    desc: "Classic pairs, escalated: fleeting previews, triple sets and cards that quietly swap seats.",
    unlockLevel: 1,
    base: 220,
    maxLevel: 200,
    tutorial: {
      title: "Memory Match",
      lines: [
        "Flip cards to find matching symbols. Clear the board before time runs out.",
        "You get a shrinking <b>preview</b> of the board at the start of every round.",
        "From level 22 unmatched cards <b>swap positions</b> after repeated misses.",
        "Every third level from 30 asks for <b>triples</b> instead of pairs.",
      ],
    },
    rounds: () => 1,
    lives: (l) => (l < 15 ? 3 : 2),

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;

      const symbols = rng.shuffle(SYMBOLS).slice(0, d.pairs);
      let deck = [];
      symbols.forEach((s) => { for (let i = 0; i < d.groups; i++) deck.push(s); });
      deck = rng.shuffle(deck);

      const { cols, rows } = gridFor(deck.length);
      const size = UI.cellSize(cols, { max: 92, min: 44, maxWidth: 560 });
      const boardEl = UI.board(cols, rows, size, 9);

      const cards = deck.map((sym, i) => {
        const node = el("button", { class: "card-tile", type: "button", style: { width: size + "px", height: size + "px" } }, [
          el("div", { class: "card-inner" }, [
            el("div", { class: "card-face card-front", text: "?" }),
            el("div", { class: "card-face card-back", text: sym }),
          ]),
        ]);
        node.dataset.sym = sym;
        node.addEventListener("click", () => flip(node));
        boardEl.appendChild(node);
        return node;
      });

      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: `${d.pairs} ${d.groups === 3 ? "triples" : "pairs"}` }),
        d.swap ? el("span", { class: "mini-chip hot", text: "cards swap" }) : null,
      ]));
      ctx.stage.appendChild(boardEl);
      ctx.prompt("Memorise the board…");

      let open = [];
      let matched = 0;
      let misses = 0;
      let sinceSwap = 0;
      let busy = true;

      /* ------------------------------------------------- preview phase */
      cards.forEach((c) => c.classList.add("flipped"));
      ctx.after(d.preview, () => {
        cards.forEach((c) => c.classList.remove("flipped"));
        ctx.after(360, () => {
          busy = false;
          ctx.prompt(`Find all ${d.pairs} ${d.groups === 3 ? "triples" : "pairs"}`);
          ctx.setTimer(d.time);
        });
      });

      function swapCards() {
        const closed = cards.filter((c) => !c.classList.contains("matched"));
        if (closed.length < 3) return;
        const children = Array.from(boardEl.children);
        const slots = [];
        children.forEach((c, i) => { if (!c.classList.contains("matched")) slots.push(i); });
        const shuffled = rng.shuffle(slots.map((i) => children[i]));
        const next = children.slice();
        slots.forEach((slot, k) => { next[slot] = shuffled[k]; });
        const frag = document.createDocumentFragment();
        next.forEach((c) => frag.appendChild(c));
        boardEl.appendChild(frag);
        NF.Toast.show("The cards moved!", "🔀", "", 1400);
        NF.Audio.tick();
      }

      function flip(node) {
        if (busy || ctx.locked) return;
        if (node.classList.contains("flipped") || node.classList.contains("matched")) return;
        node.classList.add("flipped");
        NF.Audio.click();
        NF.Haptics.tap();
        open.push(node);
        if (open.length < d.groups) return;

        busy = true;
        const syms = open.map((c) => c.dataset.sym);
        const same = syms.every((s) => s === syms[0]);
        const group = open.slice();
        open = [];

        if (same) {
          matched++;
          ctx.tally(1, 1);
          group.forEach((c) => c.classList.add("matched"));
          NF.Audio.good();
          NF.Fx.Particles.burstAt(group[0], { count: 10, speed: 2 });
          if (d.fog) ctx.after(420, () => group.forEach((c) => (c.style.opacity = "0.18")));
          busy = false;
          if (matched >= d.pairs) {
            ctx.lockInput();
            ctx.fxGood(boardEl);
            ctx.win({ quality: 1 + clamp((d.pairs - misses) / Math.max(1, d.pairs), 0, 1) * 0.4 });
          }
        } else {
          misses++;
          sinceSwap++;
          ctx.tally(0, 1);
          NF.Audio.bad();
          group.forEach((c) => NF.Fx.shake(c));
          ctx.after(clamp(760 - ctx.level * 4, 420, 760), () => {
            group.forEach((c) => c.classList.remove("flipped"));
            if (d.swap && sinceSwap >= d.swap) { sinceSwap = 0; swapCards(); }
            busy = false;
          });
        }
      }
    },
  });
})(window);
