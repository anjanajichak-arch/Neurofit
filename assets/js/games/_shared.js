/* ==========================================================================
   NeuroFit — games/_shared.js
   Small building blocks reused by the game modules (boards, option rows,
   responsive sizing). Keeps each game file focused on its own logic.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;

  /** Cell size that keeps an N-wide board inside the stage on any screen. */
  function cellSize(cols, opts) {
    const o = opts || {};
    const max = o.max || 92;
    const min = o.min || 34;
    const gap = o.gap || 10;
    const avail = Math.min(
      (window.innerWidth || 900) - 72,
      o.maxWidth || 560,
      ((window.innerHeight || 800) - 380) * 1.6 + 260
    );
    return clamp(Math.floor((avail - gap * (cols - 1)) / cols), min, max);
  }

  function board(cols, rows, size, gap) {
    return el("div", {
      class: "board",
      style: {
        gridTemplateColumns: `repeat(${cols}, ${size}px)`,
        gridTemplateRows: `repeat(${rows}, ${size}px)`,
        gap: (gap || 10) + "px",
      },
    });
  }

  function tile(content, attrs) {
    const a = Object.assign({ class: "tile", type: "button" }, attrs || {});
    a.class = "tile " + (attrs && attrs.class ? attrs.class : "");
    return el("button", a, content == null ? null : String(content));
  }

  /**
   * Multiple-choice row with 1..9 keyboard shortcuts.
   * onPick(value, buttonEl, index)
   */
  function options(values, onPick, opts) {
    const o = opts || {};
    const wrap = el("div", { class: "opts" });
    const showKeys = NF.Store.data.settings.showKeys !== false && values.length <= 9;
    values.forEach((v, i) => {
      const btn = el("button", { class: "opt", type: "button" }, String(o.label ? o.label(v) : v));
      if (showKeys) btn.appendChild(el("span", { class: "key", text: String(i + 1) }));
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        NF.Audio.click();
        NF.Haptics.tap();
        onPick(v, btn, i);
      });
      wrap.appendChild(btn);
    });
    wrap.pick = (i) => {
      const btn = wrap.children[i];
      if (btn && !btn.disabled) btn.click();
    };
    wrap.lock = () => Array.from(wrap.children).forEach((b) => (b.disabled = true));
    return wrap;
  }

  /** Reveal correct/incorrect styling on an options row. */
  function markOptions(wrap, values, chosen, answer) {
    Array.from(wrap.children).forEach((btn, i) => {
      btn.disabled = true;
      if (values[i] === answer) btn.classList.add("correct");
      else if (values[i] === chosen) btn.classList.add("wrong");
      else btn.classList.add("dim");
    });
  }

  /** Unique distractor generator around a numeric answer. */
  function distractors(answer, count, rng, spread) {
    const out = new Set([answer]);
    const s = spread || Math.max(2, Math.round(Math.abs(answer) * 0.18) + 2);
    let guard = 0;
    while (out.size < count + 1 && guard++ < 400) {
      let d = answer + rng.int(-s, s);
      if (rng.chance(0.25)) d = answer + rng.pick([-1, 1]) * rng.int(1, 3);
      if (rng.chance(0.15)) d = Math.round(answer * rng.pick([0.5, 1.5, 2]));
      if (d === answer || out.has(d)) continue;
      if (answer >= 0 && d < 0) continue;
      out.add(d);
    }
    const arr = Array.from(out).filter((v) => v !== answer);
    // Guarantee a full option row even if the random search stalled.
    let k = 1;
    while (arr.length < count) {
      const filler = answer + k * (s + 1);
      if (!arr.includes(filler) && filler !== answer) arr.push(filler);
      k++;
      if (k > 200) break;
    }
    return rng.shuffle(arr).slice(0, count);
  }

  NF.GameUI = { cellSize, board, tile, options, markOptions, distractors };
})(window);
