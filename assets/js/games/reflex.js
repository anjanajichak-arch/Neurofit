/* ==========================================================================
   NeuroFit — games/reflex.js   "Reflex Grid"
   Go / no-go reaction training with shape rules, gold bonuses and
   shrinking targets. Reaction times feed your profile stats.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, clamp } = NF.util;

  function difficulty(level) {
    return {
      count: clamp(6 + Math.floor(level / 4), 6, 18),
      life: Math.round(NF.Diff.ramp(level, 1600, 600, 70)),
      size: Math.round(NF.Diff.ramp(level, 78, 34, 70)),
      gap: Math.round(NF.Diff.ramp(level, 950, 330, 70)),
      noGo: level < 3 ? 0 : level < 10 ? 0.2 : level < 25 ? 0.3 : 0.36,
      gold: level >= 6 ? 0.1 : 0,
      shapeRule: level >= 18,
      double: level >= 30,
      allowedMisses: level < 12 ? 2 : 1,
    };
  }

  NF.Games.register({
    id: "reflex",
    name: "Reflex Grid",
    icon: "⚡",
    category: "Speed",
    desc: "Hit the go-targets the instant they appear, ignore the traps — and obey the shape rule once it kicks in.",
    unlockLevel: 1,
    base: 90,
    maxLevel: 200,
    tutorial: {
      title: "Reflex Grid",
      lines: [
        "Tap <b style='color:var(--good)'>green</b> targets fast. Never tap <b style='color:var(--bad)'>red</b> ones.",
        "<b style='color:var(--warn)'>Gold</b> targets are worth double.",
        "From level 18 a <b>shape rule</b> appears — only one shape is safe.",
        "From level 30 targets can arrive in pairs. Missing too many ends the wave.",
      ],
    },
    rounds: (l) => clamp(3 + Math.floor(l / 20), 3, 5),
    lives: () => 3,

    round(ctx) {
      const d = difficulty(ctx.level);
      const rng = ctx.rng;
      const shapeRule = d.shapeRule ? rng.pick(["circle", "square"]) : null;

      const field = el("div", { class: "reflex-field" });
      const stats = el("div", { class: "reflex-stats" }, [
        el("span", { html: "Hits <b id='rfHit'>0</b>" }),
        el("span", { html: "Missed <b id='rfMiss'>0</b>" }),
        el("span", { html: "Best <b id='rfBest'>–</b>" }),
        el("span", { html: "Last <b id='rfLast'>–</b>" }),
      ]);

      ctx.stage.appendChild(el("div", { class: "chips-inline" }, [
        el("span", { class: "mini-chip", text: `${d.count} targets` }),
        shapeRule ? el("span", { class: "mini-chip hot", text: `tap ${shapeRule}s only` }) : null,
        d.double ? el("span", { class: "mini-chip", text: "pairs" }) : null,
      ]));
      ctx.stage.appendChild(field);
      ctx.stage.appendChild(stats);
      ctx.prompt(shapeRule ? `Only <b>${shapeRule}s</b> are safe this wave` : "Green = tap · Red = don't");

      const hitEl = stats.querySelector("#rfHit");
      const missEl = stats.querySelector("#rfMiss");
      const bestEl = stats.querySelector("#rfBest");
      const lastEl = stats.querySelector("#rfLast");

      let spawned = 0, hits = 0, missed = 0, goTotal = 0, bonus = 0, best = 0;
      let active = 0;
      let finished = false;

      const spawnOne = () => {
        const rect = field.getBoundingClientRect();
        const size = d.size + rng.int(-4, 8);
        const pad = 6;
        const x = rng.int(pad, Math.max(pad + 1, Math.floor(rect.width - size - pad)));
        const y = rng.int(pad, Math.max(pad + 1, Math.floor(rect.height - size - pad)));

        let kind = "go";
        if (rng.chance(d.noGo)) kind = "no";
        else if (rng.chance(d.gold)) kind = "gold";

        // With a shape rule, the shape decides validity — not the colour.
        let shape = "circle";
        let valid = kind !== "no";
        if (shapeRule) {
          shape = rng.chance(0.5) ? "circle" : "square";
          valid = shape === shapeRule && kind !== "no";
          if (!valid) kind = kind === "gold" ? "gold" : kind;
        }
        if (valid) goTotal++;

        const node = el("div", {
          class: `target ${kind}${shape === "square" ? " square" : ""}`,
          style: { left: x + "px", top: y + "px", width: size + "px", height: size + "px" },
          text: kind === "gold" ? "★" : "",
        });
        const born = ctx.now();
        let alive = true;
        active++;

        const kill = (popped) => {
          if (!alive) return;
          alive = false;
          active--;
          node.classList.add("pop");
          setTimeout(() => node.remove(), 180);
          if (!popped && valid) {
            missed++;
            missEl.textContent = missed;
            NF.Audio.tick();
          }
          checkEnd();
        };

        node.addEventListener("pointerdown", (e) => {
          e.stopPropagation();
          if (!alive || finished) return;
          if (!valid) {
            alive = false;
            active--;
            node.remove();
            NF.Audio.bad();
            NF.Haptics.bad();
            finished = true;
            ctx.lockInput();
            ctx.lose(shapeRule ? `That was a ${shape} — rule says ${shapeRule}s` : "Tapped a trap target");
            return;
          }
          const rt = Math.round(ctx.now() - born);
          ctx.reaction(rt);
          hits++;
          if (kind === "gold") bonus += 40;
          if (!best || rt < best) { best = rt; bestEl.textContent = best + "ms"; }
          lastEl.textContent = rt + "ms";
          hitEl.textContent = hits;
          NF.Audio.tone(660 + Math.max(0, 900 - rt), { type: "sine", dur: 0.07, gain: 0.14 });
          NF.Haptics.tap();
          NF.Fx.Particles.burstAt(node, { count: 10, speed: 2.4 });
          kill(true);
        });

        field.appendChild(node);
        ctx.after(d.life, () => kill(false));
      };

      const checkEnd = () => {
        if (finished) return;
        if (spawned >= d.count && active <= 0) {
          finished = true;
          ctx.lockInput();
          const need = Math.max(1, goTotal - d.allowedMisses);
          if (hits >= need) {
            const avg = best || 600;
            const speedQ = clamp(1.5 - avg / 900, 0.6, 1.5);
            ctx.tally(hits, goTotal);
            ctx.fxGood(field);
            if (bonus) ctx.note("gold");
            ctx.win({ quality: speedQ + bonus / 220, delay: 700 });
          } else {
            ctx.tally(hits, goTotal);
            ctx.lose(`Only ${hits}/${goTotal} targets hit`);
          }
        }
      };

      const spawnLoop = () => {
        if (finished) return;
        if (spawned >= d.count) { checkEnd(); return; }
        spawnOne();
        spawned++;
        if (d.double && spawned < d.count && rng.chance(0.3)) {
          spawnOne();
          spawned++;
        }
        ctx.after(d.gap + rng.int(-90, 140), spawnLoop);
      };

      ctx.setTimer((d.count * d.gap + d.life) / 1000 + 2.5, { silent: true, onEnd: () => {} });
      ctx.after(450, spawnLoop);
    },
  });
})(window);
