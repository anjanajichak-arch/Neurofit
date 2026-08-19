/* ==========================================================================
   NeuroFit — core/fx.js
   Toasts, floating score popups, screen shake and a lightweight
   particle/confetti system on a single shared canvas (rAF, auto-sleeps).
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;
  const { el, now } = NF.util;

  /* ------------------------------------------------------------- toasts */
  const Toast = {
    root: null,
    mount() {
      this.root = document.getElementById("toasts");
      if (!this.root) {
        this.root = el("div", { id: "toasts", class: "toasts" });
        document.body.appendChild(this.root);
      }
    },
    show(message, icon, kind, ms) {
      if (!this.root) this.mount();
      const node = el("div", { class: `toast ${kind || ""}` }, [
        el("span", { class: "t-ico", text: icon || "🧠" }),
        el("span", { text: message }),
      ]);
      this.root.appendChild(node);
      // Cap simultaneous toasts so fast games don't stack a wall of them.
      while (this.root.children.length > 3) this.root.removeChild(this.root.firstChild);
      const life = ms || 2600;
      setTimeout(() => {
        node.classList.add("out");
        setTimeout(() => node.remove(), 280);
      }, life);
      return node;
    },
    good(m, i) { return this.show(m, i || "✅", "good"); },
    bad(m, i) { return this.show(m, i || "⚠️", "bad"); },
  };

  /* --------------------------------------------------------- particles */
  const Particles = {
    canvas: null,
    ctx: null,
    items: [],
    running: false,
    dpr: 1,

    mount() {
      this.canvas = document.getElementById("fxCanvas");
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext("2d");
      this.resize();
      window.addEventListener("resize", () => this.resize(), { passive: true });
    },

    resize() {
      if (!this.canvas) return;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.floor(window.innerWidth * this.dpr);
      this.canvas.height = Math.floor(window.innerHeight * this.dpr);
      this.canvas.style.width = window.innerWidth + "px";
      this.canvas.style.height = window.innerHeight + "px";
    },

    get reduced() {
      return document.documentElement.dataset.motion === "off";
    },

    burst(x, y, opts) {
      if (!this.ctx || this.reduced) return;
      const o = opts || {};
      const count = o.count || 22;
      const hue = o.hue != null ? o.hue : Number(getComputedStyle(document.documentElement).getPropertyValue("--hue")) || 258;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = (o.speed || 3.2) * (0.5 + Math.random());
        this.items.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1,
          life: 1,
          decay: 0.012 + Math.random() * 0.016,
          size: (o.size || 4) * (0.6 + Math.random() * 0.9),
          color: o.color || `hsl(${hue + (Math.random() * 60 - 30)} 90% ${60 + Math.random() * 20}%)`,
          gravity: o.gravity == null ? 0.12 : o.gravity,
          shape: o.shape || "circle",
        });
      }
      this.start();
    },

    confetti(count) {
      if (!this.ctx || this.reduced) return;
      const n = count || 90;
      const hue = Number(getComputedStyle(document.documentElement).getPropertyValue("--hue")) || 258;
      for (let i = 0; i < n; i++) {
        this.items.push({
          x: Math.random() * window.innerWidth,
          y: -20 - Math.random() * 160,
          vx: (Math.random() - 0.5) * 2.4,
          vy: 2 + Math.random() * 3.4,
          life: 1,
          decay: 0.004 + Math.random() * 0.004,
          size: 4 + Math.random() * 6,
          color: `hsl(${hue + Math.random() * 140 - 40} 90% ${58 + Math.random() * 22}%)`,
          gravity: 0.045,
          spin: (Math.random() - 0.5) * 0.35,
          rot: Math.random() * Math.PI,
          shape: "rect",
        });
      }
      this.start();
    },

    /** Burst centred on a DOM element. */
    burstAt(node, opts) {
      if (!node || !node.getBoundingClientRect) return;
      const r = node.getBoundingClientRect();
      this.burst(r.left + r.width / 2, r.top + r.height / 2, opts);
    },

    start() {
      if (this.running) return;
      this.running = true;
      const step = () => {
        if (!this.ctx) { this.running = false; return; }
        const c = this.ctx;
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.clearRect(0, 0, window.innerWidth, window.innerHeight);
        for (let i = this.items.length - 1; i >= 0; i--) {
          const p = this.items[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += p.gravity;
          p.vx *= 0.992;
          p.life -= p.decay;
          if (p.life <= 0 || p.y > window.innerHeight + 60) {
            this.items.splice(i, 1);
            continue;
          }
          c.globalAlpha = Math.max(0, Math.min(1, p.life));
          c.fillStyle = p.color;
          if (p.shape === "rect") {
            p.rot += p.spin || 0;
            c.save();
            c.translate(p.x, p.y);
            c.rotate(p.rot);
            c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
            c.restore();
          } else {
            c.beginPath();
            c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            c.fill();
          }
        }
        c.globalAlpha = 1;
        if (this.items.length) requestAnimationFrame(step);
        else {
          c.clearRect(0, 0, window.innerWidth, window.innerHeight);
          this.running = false;
        }
      };
      requestAnimationFrame(step);
    },
  };

  /* ----------------------------------------------------- misc feedback */
  const Fx = {
    Toast,
    Particles,

    mount() {
      Toast.mount();
      Particles.mount();
    },

    /** Floating "+120" text inside a positioned container. */
    floatScore(container, text, bad) {
      if (!container) return;
      const node = el("div", { class: `float-score${bad ? " bad" : ""}`, text });
      container.appendChild(node);
      setTimeout(() => node.remove(), 1050);
    },

    shake(node) {
      if (!node || document.documentElement.dataset.motion === "off") return;
      node.classList.remove("anim-shake");
      void node.offsetWidth; // restart animation
      node.classList.add("anim-shake");
      setTimeout(() => node.classList.remove("anim-shake"), 420);
    },

    flash(node, cls, ms) {
      if (!node) return;
      node.classList.add(cls);
      setTimeout(() => node.classList.remove(cls), ms || 380);
    },
  };

  NF.Fx = Fx;
  NF.Toast = Toast;
})(window);
