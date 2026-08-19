/* ==========================================================================
   NeuroFit — core/audio.js
   Tiny WebAudio synth: lazy context, master gain, ADSR-ish envelopes,
   musical scales for sequence games. Never throws if audio is unavailable.
   ========================================================================== */
(function (window) {
  "use strict";

  const NF = window.NF;

  const Audio = {
    ctx: null,
    master: null,
    enabled: true,
    volume: 0.5,
    ready: false,

    init(settings) {
      this.enabled = settings ? settings.sound !== false : true;
      this.volume = settings && typeof settings.volume === "number" ? settings.volume : 0.5;
      // The context is created lazily on the first user gesture (autoplay policy).
      const unlock = () => this.resume();
      ["pointerdown", "keydown", "touchstart"].forEach((ev) =>
        window.addEventListener(ev, unlock, { passive: true })
      );
    },

    ensure() {
      if (this.ctx) return this.ctx;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.ctx.destination);
        this.ready = true;
      } catch (e) {
        this.ctx = null;
      }
      return this.ctx;
    },

    resume() {
      const ctx = this.ensure();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    },

    setEnabled(on) {
      this.enabled = !!on;
      if (on) this.resume();
    },

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.master) this.master.gain.value = this.volume;
    },

    /** Core voice: one oscillator through a gain envelope. */
    tone(freq, opts) {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx || ctx.state === "suspended") { this.resume(); if (!ctx) return; }
      const o = opts || {};
      const type = o.type || "sine";
      const dur = o.dur || 0.16;
      const gainPeak = (o.gain == null ? 0.22 : o.gain);
      const t0 = ctx.currentTime + (o.delay || 0);
      try {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), t0 + Math.min(0.02, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      } catch (e) {
        /* ignore */
      }
    },

    chord(freqs, opts) {
      freqs.forEach((f, i) => this.tone(f, Object.assign({}, opts, { delay: (opts && opts.delay || 0) + i * 0.035 })));
    },

    noise(dur, gain) {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      try {
        const len = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        const g = ctx.createGain();
        g.gain.value = gain == null ? 0.12 : gain;
        src.buffer = buf;
        src.connect(g);
        g.connect(this.master);
        src.start();
      } catch (e) { /* ignore */ }
    },

    /* ------------------------------------------------------ named cues */
    click() { this.tone(520, { type: "triangle", dur: 0.05, gain: 0.13 }); },
    tick()  { this.tone(1400, { type: "square", dur: 0.025, gain: 0.05 }); },
    hover() { this.tone(880, { type: "sine", dur: 0.03, gain: 0.05 }); },
    good() {
      this.tone(660, { type: "sine", dur: 0.1, gain: 0.18 });
      this.tone(990, { type: "sine", dur: 0.16, gain: 0.14, delay: 0.07 });
    },
    bad() {
      this.tone(190, { type: "sawtooth", dur: 0.22, gain: 0.16, slideTo: 90 });
      this.noise(0.12, 0.05);
    },
    combo(n) {
      const base = 520 * Math.pow(1.0595, Math.min(24, n * 2));
      this.tone(base, { type: "triangle", dur: 0.1, gain: 0.16 });
    },
    levelUp() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, { type: "triangle", dur: 0.26, gain: 0.17, delay: i * 0.09 })
      );
    },
    fail() {
      [392, 349.23, 293.66].forEach((f, i) =>
        this.tone(f, { type: "sine", dur: 0.3, gain: 0.16, delay: i * 0.13 })
      );
    },
    fanfare() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        this.tone(f, { type: "triangle", dur: 0.34, gain: 0.15, delay: i * 0.075 })
      );
    },
    countdown(n) { this.tone(n <= 1 ? 880 : 520, { type: "sine", dur: 0.12, gain: 0.14 }); },
    /** Pentatonic pads for Sequence Echo — index 0..8 */
    pad(i) {
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
      this.tone(scale[i % scale.length], { type: "sine", dur: 0.34, gain: 0.2 });
    },
    /** Spoken-ish blip for N-Back letters (distinct pitch per letter). */
    letter(ch) {
      const idx = "CHKLQRST".indexOf(ch);
      this.tone(330 + (idx < 0 ? 0 : idx) * 42, { type: "square", dur: 0.14, gain: 0.09 });
    },
  };

  NF.Audio = Audio;

  /* ----------------------------------------------------------- haptics */
  NF.Haptics = {
    enabled: true,
    can: typeof navigator !== "undefined" && !!navigator.vibrate,
    init(settings) { this.enabled = settings ? settings.haptics !== false : true; },
    setEnabled(on) { this.enabled = !!on; },
    fire(pattern) {
      if (!this.enabled || !this.can) return;
      try { navigator.vibrate(pattern); } catch (e) { /* ignore */ }
    },
    tap() { this.fire(12); },
    good() { this.fire([16, 30, 22]); },
    bad() { this.fire(140); },
    win() { this.fire([30, 40, 30, 40, 70]); },
  };
})(window);
