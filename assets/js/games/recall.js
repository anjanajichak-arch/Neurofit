/* ==========================================================================
   NeuroFit — games/recall.js   "Spatial Recall"
   Grid memory with four stacking mechanics:
     order → mental rotation / mirroring → decoy tiles → bigger grids
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;
  const UI = NF.GameUI;

  function difficulty(level) {
    const size = level < 7 ? 3 : level < 15 ? 4 : level < 29 ? 5 : level < 49 ? 6 : 7;
    const cells = size * size;
    const seq = clamp(3 + Math.floor(level / 3.2), 3, Math.max(4, Math.floor(cells * 0.45)));
    return {
      size,
      cells,
      seq,
      flash: Math.round(NF.Diff.ramp(level, 620, 260, 60)),
      gapMs: Math.round(NF.Diff.ramp(level, 210, 90, 60)),
      ordered: level >= 10,
      transform: level >= 22,
      decoys: level >= 34 ? clamp(Math.floor((level - 30) / 8), 1, 4) : 0,
      answerTime: 4 + clamp(3 + Math.floor(level / 3.2), 3, 14) * NF.Diff.ramp(level, 1.5, 0.85, 70),
    };
  }

  /** index maps for the "the grid moved" twist */
  const TRANSFORMS = {
    none: { label: "", map: (i) => i },
    cw: { label: "rotated 90° ↻", map: (i, n) => { const r = (i / n) | 0, c = i % n; return c * n + (n - 1 - r); } },
    ccw: { label: "rotated 90° ↺", map: (i, n) => { const r = (i / n) | 0, c = i % n; return (n - 1 - c) * n + r; } },
    flip: { label: "mirrored ⇄", map: (i, n) => { const r = (i / n) | 0, c = i % n; return r * n + (n - 1 - c); } },
    half: { label: "rotated 180° ⟳", map: (i, n) => n * n - 1 - i },
  };

  NF.Games.register({
    id: "recall",
    name: "Spatial Recall",
    icon: "🧩",
    category: "Memory",
    desc: "Memorise the lit tiles, then reproduce them — before the grid rotates, mirrors and fills with decoys.",
    unlockLevel: 1,
    base: 110,
    maxLevel: 200,
    tutorial: {
      title: "Spatial Recall",
      lines: [
        "Watch the tiles light up, then click them back.",
        "From level 10 the <b>order matters</b>.",
        "From level 22 the grid <b>rotates or mirrors</b> before your turn — remap the positions in your head.",
        "From level 34 <b>amber decoys</b> appear: never click those.",
      ],
    },
    rounds: (l) => clamp(3 + Math.floor(l / 14), 3, 6),
    lives: () => 3,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;
      const n = d.size;

      const targets = rng.sample(0, d.cells - 1, d.seq);
      const decoyPool = [];
      for (let i = 0; i < d.cells; i++) if (!targets.includes(i)) decoyPool.push(i);
      const decoys = d.decoys ? rng.shuffle(decoyPool).slice(0, d.decoys) : [];

      const tKey = d.transform
        ? rng.pick(ctx.level >= 40 ? ["cw", "ccw", "flip", "half"] : ["cw", "flip"])
        : "none";
      const T = TRANSFORMS[tKey];
      const mapped = targets.map((i) => T.map(i, n));
      const mappedDecoys = decoys.map((i) => T.map(i, n));

      const size = UI.cellSize(n, { max: 88, min: 34, maxWidth: 520 });
      const boardEl = UI.board(n, n, size);
      const tiles = [];
      for (let i = 0; i < d.cells; i++) {
        const t = UI.tile("", { "aria-label": `tile ${i + 1}` });
        t.disabled = true;
        t.addEventListener("click", () => onClick(i, t));
        tiles.push(t);
        boardEl.appendChild(t);
      }

      const info = el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: `${d.seq} tiles` }),
        d.ordered ? el("span", { class: "mini-chip hot", text: "in order" }) : null,
        d.decoys ? el("span", { class: "mini-chip", text: `${d.decoys} decoy${d.decoys > 1 ? "s" : ""}` }) : null,
        tKey !== "none" ? el("span", { class: "mini-chip hot", text: "grid shifts" }) : null,
      ]);

      ctx.stage.appendChild(info);
      ctx.stage.appendChild(boardEl);
      ctx.prompt("Watch carefully…");

      /* ---------------------------------------------------- flash phase */
      let step = 0;
      const flashNext = () => {
        // decoys blink alongside the real sequence
        if (step >= targets.length) {
          ctx.after(320, startAnswer);
          return;
        }
        const idx = targets[step];
        const tile = tiles[idx];
        tile.classList.add("lit");
        NF.Audio.pad(step % 9);
        if (decoys.length && step < decoys.length) {
          const dt = tiles[decoys[step]];
          dt.classList.add("hint");
          dt.style.background = "rgba(255,204,92,.22)";
          ctx.after(d.flash, () => {
            dt.classList.remove("hint");
            dt.style.background = "";
          });
        }
        ctx.after(d.flash, () => {
          tile.classList.remove("lit");
          step++;
          ctx.after(d.gapMs, flashNext);
        });
      };
      ctx.after(560, flashNext);

      /* --------------------------------------------------- answer phase */
      let expected = 0;
      const found = new Set();
      let active = false;

      function startAnswer() {
        active = true;
        tiles.forEach((t) => (t.disabled = false));
        if (tKey !== "none") {
          ctx.prompt(`The grid <b>${T.label}</b> — click the new positions${d.ordered ? " in order" : ""}`);
          NF.Fx.flash(boardEl, "anim-pop", 400);
        } else {
          ctx.prompt(d.ordered ? "Repeat the sequence <b>in order</b>" : "Click every tile you saw");
        }
        ctx.setTimer(d.answerTime);
      }

      function onClick(i, tile) {
        if (!active || ctx.locked) return;
        NF.Haptics.tap();
        if (mappedDecoys.includes(i)) {
          fail(tile, "Decoy tile!");
          return;
        }
        const pos = mapped.indexOf(i);
        if (pos < 0 || found.has(i)) {
          fail(tile, "Wrong tile");
          return;
        }
        if (d.ordered && pos !== expected) {
          fail(tile, "Out of order");
          return;
        }
        found.add(i);
        expected++;
        tile.classList.add("good");
        tile.disabled = true;
        NF.Audio.pad(pos % 9);
        ctx.tally(1, 1);
        if (found.size === mapped.length) {
          active = false;
          ctx.lockInput();
          ctx.fxGood(boardEl);
          ctx.win({ quality: 1 + (d.decoys ? 0.1 : 0) + (tKey !== "none" ? 0.12 : 0) });
        }
      }

      function fail(tile, why) {
        if (!active) return;
        active = false;
        ctx.lockInput();
        tile.classList.add("bad");
        tiles.forEach((t) => (t.disabled = true));
        mapped.forEach((i) => { if (!found.has(i)) tiles[i].classList.add("hint"); });
        ctx.tally(0, 1);
        ctx.lose(why);
      }
    },
  });
})(window);
