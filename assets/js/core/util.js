/* ==========================================================================
   NeuroFit — core/util.js
   Namespace, DOM helpers, seeded RNG, math + formatting utilities.
   Loaded first; every other file attaches to window.NF.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = (window.NF = window.NF || {});

  /* ---------------------------------------------------------------- DOM */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /**
   * Create an element. `attrs` supports class, text, html, style (object),
   * dataset (object), aria-*, on* handlers and any other attribute.
   */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const key in attrs) {
        const val = attrs[key];
        if (val === null || val === undefined || val === false) continue;
        if (key === "class" || key === "className") node.className = val;
        else if (key === "text") node.textContent = val;
        else if (key === "html") node.innerHTML = val;
        else if (key === "style" && typeof val === "object") Object.assign(node.style, val);
        else if (key === "dataset") Object.assign(node.dataset, val);
        else if (key.startsWith("on") && typeof val === "function") {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else node.setAttribute(key, val === true ? "" : val);
      }
    }
    if (children != null) {
      (Array.isArray(children) ? children : [children]).forEach((c) => {
        if (c === null || c === undefined || c === false) return;
        node.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
      });
    }
    return node;
  }

  const clear = (node) => {
    while (node && node.firstChild) node.removeChild(node.firstChild);
    return node;
  };

  /* --------------------------------------------------------------- Math */
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const round = (v, p = 0) => {
    const m = Math.pow(10, p);
    return Math.round(v * m) / m;
  };
  /** Smooth 0..1 ramp used for difficulty curves. */
  const curve = (level, span) => 1 - Math.pow(1 - clamp(level / span, 0, 1), 1.7);

  /* ---------------------------------------------------------------- RNG */
  /** Deterministic PRNG (mulberry32) so daily challenges are reproducible. */
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    const rnd = function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rnd.int = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
    rnd.pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    rnd.chance = (p) => rnd() < p;
    rnd.shuffle = (arr) => {
      const a2 = arr.slice();
      for (let i = a2.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a2[i], a2[j]] = [a2[j], a2[i]];
      }
      return a2;
    };
    /** n unique integers in [min,max]. */
    rnd.sample = (min, max, n) => {
      const pool = [];
      for (let i = min; i <= max; i++) pool.push(i);
      return rnd.shuffle(pool).slice(0, Math.min(n, pool.length));
    };
    return rnd;
  }

  /** Shared non-deterministic RNG with the same helper surface. */
  const rng = makeRng((Math.random() * 0xffffffff) >>> 0);

  const hashString = (str) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  /* --------------------------------------------------------- Formatting */
  const fmtNum = (n) => Math.round(n).toLocaleString("en-US");
  const fmtTime = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  const fmtDuration = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${sec}s`;
  };
  const todayKey = (d) => {
    const t = d || new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  };
  const dayOffsetKey = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return todayKey(d);
  };

  /* ------------------------------------------------------------- Timing */
  const now = () => (window.performance && performance.now ? performance.now() : Date.now());
  const nextFrame = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

  NF.util = {
    $, $$, el, clear,
    clamp, lerp, round, curve,
    makeRng, rng, hashString,
    fmtNum, fmtTime, fmtDuration, todayKey, dayOffsetKey,
    now, nextFrame,
  };
})(window);
