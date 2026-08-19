/* ==========================================================================
   NeuroFit — games/tactics.js   "Tac-Tactics"
   Adversarial planning. 3×3 with a difficulty-scaled minimax (alpha-beta),
   then 4×4 connect-4-in-a-row against a depth-limited heuristic search.
   The search never touches the DOM (the old build's bug) and is memoised.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;

  const HUMAN = 1;
  const AI = 2;

  function difficulty(level) {
    if (level < 20) {
      return {
        n: 3, win: 3,
        depth: 9,
        blunder: level < 4 ? 0.6 : level < 8 ? 0.35 : level < 13 ? 0.15 : 0,
        label: level < 4 ? "Rookie AI" : level < 8 ? "Casual AI" : level < 13 ? "Sharp AI" : "Perfect AI",
      };
    }
    return {
      n: 4, win: 4,
      depth: level < 30 ? 3 : level < 45 ? 4 : level < 70 ? 5 : 6,
      blunder: level < 26 ? 0.18 : level < 40 ? 0.06 : 0,
      label: `4×4 depth-${level < 30 ? 3 : level < 45 ? 4 : level < 70 ? 5 : 6} AI`,
    };
  }

  /* --------------------------------------------------------------- rules */
  function linesFor(n, k) {
    const lines = [];
    const idx = (r, c) => r * n + c;
    for (let r = 0; r < n; r++)
      for (let c = 0; c + k <= n; c++) lines.push(Array.from({ length: k }, (_, i) => idx(r, c + i)));
    for (let c = 0; c < n; c++)
      for (let r = 0; r + k <= n; r++) lines.push(Array.from({ length: k }, (_, i) => idx(r + i, c)));
    for (let r = 0; r + k <= n; r++)
      for (let c = 0; c + k <= n; c++) {
        lines.push(Array.from({ length: k }, (_, i) => idx(r + i, c + i)));
        lines.push(Array.from({ length: k }, (_, i) => idx(r + i, c + k - 1 - i)));
      }
    return lines;
  }

  function winnerOf(board, lines) {
    for (const line of lines) {
      const first = board[line[0]];
      if (!first) continue;
      let all = true;
      for (let i = 1; i < line.length; i++) if (board[line[i]] !== first) { all = false; break; }
      if (all) return { player: first, line };
    }
    return null;
  }

  /** Heuristic for depth-limited 4×4 search. */
  function evaluate(board, lines) {
    let score = 0;
    for (const line of lines) {
      let ai = 0, hu = 0;
      for (const i of line) {
        if (board[i] === AI) ai++;
        else if (board[i] === HUMAN) hu++;
      }
      if (ai && hu) continue;
      if (ai) score += Math.pow(10, ai);
      if (hu) score -= Math.pow(10, hu) * 1.15;
    }
    return score;
  }

  function search(board, lines, player, depth, alpha, beta, maxDepth) {
    const w = winnerOf(board, lines);
    if (w) return { score: w.player === AI ? 1000 - (maxDepth - depth) : -1000 + (maxDepth - depth) };
    const empty = [];
    for (let i = 0; i < board.length; i++) if (!board[i]) empty.push(i);
    if (!empty.length) return { score: 0 };
    if (depth <= 0) return { score: evaluate(board, lines) };

    let bestIdx = empty[0];
    if (player === AI) {
      let best = -Infinity;
      for (const i of empty) {
        board[i] = AI;
        const s = search(board, lines, HUMAN, depth - 1, alpha, beta, maxDepth).score;
        board[i] = 0;
        if (s > best) { best = s; bestIdx = i; }
        alpha = Math.max(alpha, s);
        if (beta <= alpha) break;
      }
      return { score: best, index: bestIdx };
    }
    let best = Infinity;
    for (const i of empty) {
      board[i] = HUMAN;
      const s = search(board, lines, AI, depth - 1, alpha, beta, maxDepth).score;
      board[i] = 0;
      if (s < best) { best = s; bestIdx = i; }
      beta = Math.min(beta, s);
      if (beta <= alpha) break;
    }
    return { score: best, index: bestIdx };
  }

  NF.Games.register({
    id: "tactics",
    name: "Tac-Tactics",
    icon: "♟️",
    category: "Reasoning",
    desc: "Outplay a scaling adversary: sloppy rookie, perfect 3×3 minimax, then a 4-in-a-row hunter on 4×4.",
    unlockLevel: 4,
    base: 260,
    maxLevel: 200,
    tutorial: {
      title: "Tac-Tactics",
      lines: [
        "You are <b>X</b> and always move first.",
        "A win clears the round; a <b>draw against a perfect AI</b> also counts (worth fewer points).",
        "From level 20 the board becomes <b>4×4 and you need four in a row</b>.",
        "The AI searches deeper every few levels — plan two moves ahead.",
      ],
    },
    rounds: (l) => (l < 20 ? 2 : 1),
    lives: () => 2,

    round(ctx) {
      const d = difficulty(ctx.level);
      const lines = linesFor(d.n, d.win);
      const board = new Array(d.n * d.n).fill(0);
      const rng = ctx.rng;
      let busy = false;
      let lastMove = -1;

      const boardEl = el("div", {
        class: "ttt-board",
        style: { gridTemplateColumns: `repeat(${d.n}, auto)` },
      });
      const cells = board.map((_, i) => {
        const c = el("button", { class: "ttt-cell", type: "button" });
        c.addEventListener("click", () => play(i));
        boardEl.appendChild(c);
        return c;
      });

      const status = el("div", { class: "sub-display", text: "Your move" });
      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip hot", text: d.label }),
        el("span", { class: "mini-chip", text: `${d.n}×${d.n} · ${d.win} in a row` }),
        el("span", { class: "mini-chip", text: `match ${ctx.round}/${ctx.rounds}` }),
      ]));
      ctx.stage.appendChild(boardEl);
      ctx.stage.appendChild(status);
      ctx.prompt("You are <b>X</b> — the AI is O");
      ctx.setTimer(d.n === 3 ? 60 : 120, { silent: true });

      function paint() {
        cells.forEach((c, i) => {
          const v = board[i];
          c.textContent = v === HUMAN ? "X" : v === AI ? "O" : "";
          c.className = "ttt-cell" + (v ? " taken" : "") + (v === HUMAN ? " x" : v === AI ? " o" : "") + (i === lastMove ? " last" : "");
        });
      }

      function highlight(line) {
        line.forEach((i) => cells[i].classList.add("win"));
      }

      function play(i) {
        if (busy || ctx.locked || board[i]) return;
        board[i] = HUMAN;
        lastMove = i;
        NF.Audio.click();
        NF.Haptics.tap();
        paint();
        const w = winnerOf(board, lines);
        if (w) return endMatch(w);
        if (!board.includes(0)) return endMatch(null);
        busy = true;
        status.textContent = "AI thinking…";
        ctx.after(320, aiMove);
      }

      function aiMove() {
        const empty = [];
        for (let i = 0; i < board.length; i++) if (!board[i]) empty.push(i);
        if (!empty.length) return endMatch(null);

        let move;
        if (d.blunder && rng.chance(d.blunder)) move = rng.pick(empty);
        else {
          // Keep the first 4×4 moves snappy: the branching factor is huge
          // when the board is empty, and depth pays off later anyway.
          const budget = empty.length > 13 ? Math.min(d.depth, 4) : d.depth;
          const maxDepth = Math.min(budget, empty.length);
          const res = search(board.slice(), lines, AI, maxDepth, -Infinity, Infinity, maxDepth);
          move = res.index != null ? res.index : rng.pick(empty);
        }
        board[move] = AI;
        lastMove = move;
        NF.Audio.tone(340, { type: "triangle", dur: 0.08, gain: 0.12 });
        paint();
        busy = false;
        status.textContent = "Your move";
        const w = winnerOf(board, lines);
        if (w) return endMatch(w);
        if (!board.includes(0)) return endMatch(null);
      }

      function endMatch(w) {
        busy = true;
        ctx.lockInput();
        ctx.clearTimer();
        cells.forEach((c) => c.classList.add("taken"));
        if (w) highlight(w.line);

        if (w && w.player === HUMAN) {
          status.textContent = "You win!";
          ctx.tally(1, 1);
          if (d.blunder === 0) ctx.note("win-hard");
          ctx.fxGood(boardEl);
          ctx.win({ quality: 1.35, delay: 1100 });
        } else if (!w) {
          const perfect = d.blunder === 0;
          status.textContent = perfect ? "Draw — flawless defence" : "Draw";
          if (perfect) {
            ctx.note("draw-perfect");
            ctx.tally(1, 1);
            ctx.win({ quality: 0.7, delay: 1100 });
          } else {
            ctx.tally(0, 1);
            ctx.lose("A draw isn't enough against this AI", { delay: 1200 });
          }
        } else {
          status.textContent = "AI wins";
          ctx.tally(0, 1);
          ctx.lose("The AI closed the line", { delay: 1200 });
        }
      }

      paint();
    },
  });
})(window);
