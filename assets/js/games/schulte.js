/* ==========================================================================
   NeuroFit — games/schulte.js   "Schulte Scan"
   Peripheral-vision speed drill: ascending → descending → alternating →
   two-colour Gorbov tables → alphanumeric → live reshuffles.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;
  const UI = NF.GameUI;

  const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function difficulty(level) {
    const size = level < 5 ? 3 : level < 12 ? 4 : level < 26 ? 5 : level < 60 ? 6 : 7;
    const mode =
      level < 14 ? "asc" :
      level < 20 ? "desc" :
      level < 28 ? "alt" :
      level < 38 ? "dual" :
      level < 48 ? "alpha" : "chaos";
    return {
      size,
      cells: size * size,
      mode,
      perCell: NF.Diff.ramp(level, 2.6, 1.0, 80),
      reshuffle: level >= 44 ? clamp(9 - Math.floor(level / 25), 4, 8) : 0,
    };
  }

  function buildTokens(mode, cells, rng) {
    const tokens = [];
    const order = [];
    if (mode === "asc" || mode === "desc" || mode === "alt" || mode === "chaos") {
      for (let i = 1; i <= cells; i++) tokens.push({ label: String(i), color: null, key: "n" + i });
      const asc = tokens.map((t) => t.key);
      if (mode === "asc") order.push(...asc);
      else if (mode === "desc") order.push(...asc.slice().reverse());
      else {
        // alternating: 1, N, 2, N-1 …
        let lo = 0, hi = asc.length - 1;
        while (lo <= hi) {
          order.push(asc[lo++]);
          if (lo <= hi) order.push(asc[hi--]);
        }
      }
    } else if (mode === "dual") {
      const m = Math.ceil(cells / 2);
      const redCount = cells - m;
      for (let i = 1; i <= m; i++) tokens.push({ label: String(i), color: null, key: "b" + i });
      for (let i = 1; i <= redCount; i++) tokens.push({ label: String(i), color: "#ff6b81", key: "r" + i });
      for (let i = 0; i < Math.max(m, redCount); i++) {
        if (i < m) order.push("b" + (i + 1));
        if (i < redCount) order.push("r" + (redCount - i));
      }
    } else {
      // alpha: 1, A, 2, B …
      const m = Math.ceil(cells / 2);
      const letters = cells - m;
      for (let i = 1; i <= m; i++) tokens.push({ label: String(i), color: null, key: "n" + i });
      for (let i = 0; i < letters; i++) tokens.push({ label: ALPHA[i], color: "var(--accent-2)", key: "l" + i });
      for (let i = 0; i < Math.max(m, letters); i++) {
        if (i < m) order.push("n" + (i + 1));
        if (i < letters) order.push("l" + i);
      }
    }
    return { tokens: rng.shuffle(tokens), order };
  }

  NF.Games.register({
    id: "schulte",
    name: "Schulte Scan",
    icon: "🔢",
    category: "Speed",
    desc: "Find the targets in order as fast as your eyes allow — tables grow, reverse, split by colour and reshuffle mid-run.",
    unlockLevel: 2,
    base: 200,
    maxLevel: 200,
    tutorial: {
      title: "Schulte Scan",
      lines: [
        "Click the highlighted target, then the next one, until the table is clear.",
        "Keep your eyes on the centre and use peripheral vision — that is the actual training effect.",
        "Modes unlock with level: descending, alternating ends, two-colour Gorbov tables, alphanumeric.",
        "From level 44 the table <b>reshuffles</b> while you play.",
      ],
    },
    rounds: (l) => (l < 20 ? 2 : 3),
    lives: () => 3,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;
      const { tokens, order } = buildTokens(d.mode, d.cells, rng);

      const size = UI.cellSize(d.size, { max: 78, min: 30, maxWidth: 520 });
      const boardEl = UI.board(d.size, d.size, size, 7);
      boardEl.classList.add("schulte");

      const cellMap = {};
      const cellEls = [];
      tokens.forEach((t) => {
        const cell = UI.tile(t.label, {});
        if (t.color) cell.style.color = t.color;
        cell.dataset.key = t.key;
        cell.addEventListener("click", () => click(t.key, cell));
        cellMap[t.key] = cell;
        cellEls.push(cell);
        boardEl.appendChild(cell);
      });

      const targetEl = el("div", { class: "schulte-target", html: "" });
      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: `${d.size}×${d.size}` }),
        el("span", { class: "mini-chip hot", text: d.mode === "chaos" ? "reshuffle" : d.mode }),
      ]));
      ctx.stage.appendChild(targetEl);
      ctx.stage.appendChild(boardEl);
      ctx.prompt("Find them in order — no scanning line by line!");
      ctx.setTimer(d.cells * d.perCell);

      let idx = 0;
      let sinceShuffle = 0;

      const labelFor = (key) => (tokens.find((t) => t.key === key) || {}).label || "?";
      const colorFor = (key) => (tokens.find((t) => t.key === key) || {}).color;

      const renderTarget = () => {
        const key = order[idx];
        const c = colorFor(key);
        targetEl.innerHTML = `Next <b style="${c ? `color:${c}` : ""}">${labelFor(key)}</b> <span class="faint">(${idx}/${order.length})</span>`;
      };
      renderTarget();

      function reshuffle() {
        const children = Array.from(boardEl.children);
        const openSlots = [];
        children.forEach((c, i) => { if (!c.classList.contains("dead")) openSlots.push(i); });
        if (openSlots.length < 2) return;
        const shuffled = rng.shuffle(openSlots.map((i) => children[i]));
        const next = children.slice();
        openSlots.forEach((slot, k) => { next[slot] = shuffled[k]; });
        const frag = document.createDocumentFragment();
        next.forEach((c) => frag.appendChild(c)); // appendChild moves nodes
        boardEl.appendChild(frag);
        NF.Audio.tick();
        NF.Fx.flash(boardEl, "anim-pop", 320);
      }

      function click(key, cell) {
        if (ctx.locked) return;
        if (key !== order[idx]) {
          cell.classList.add("bad");
          ctx.fxBad(cell);
          ctx.tally(0, 1);
          ctx.lockInput();
          ctx.lose(`Wrong tile — you needed ${labelFor(order[idx])}`);
          return;
        }
        cell.classList.add("good", "dead");
        cell.disabled = true;
        NF.Audio.tone(520 + idx * 12, { type: "sine", dur: 0.05, gain: 0.1 });
        NF.Haptics.tap();
        ctx.tally(1, 1);
        idx++;
        sinceShuffle++;
        if (idx >= order.length) {
          ctx.lockInput();
          ctx.fxGood(boardEl);
          ctx.win({ quality: 1 + (d.mode === "dual" || d.mode === "alpha" ? 0.15 : 0) });
          return;
        }
        if (d.reshuffle && sinceShuffle >= d.reshuffle) {
          sinceShuffle = 0;
          reshuffle();
        }
        renderTarget();
      }
    },
  });
})(window);
