/**
 * audio.js - Punchy Procedural Web Audio SFX + Haptics for BIO-HUNTER
 */
(function () {
  window.triggerHaptic = function (pattern = 18) {
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {}
  };

  class BioAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.filter = null;
      this.enabled = window.BioSave ? window.BioSave.load().soundEnabled !== false : true;
      this.xpPitch = 0;
      this.xpTimer = null;
      this.tinOsc = null;
      this.tinGain = null;
      this.tinTimer = null;
    }

    ensure() {
      if (!this.ctx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.filter = this.ctx.createBiquadFilter();
          this.filter.type = 'lowpass';
          this.filter.frequency.value = 20000;
          this.master = this.ctx.createGain();
          this.master.gain.value = this.enabled ? 0.42 : 0;
          this.filter.connect(this.master);
          this.master.connect(this.ctx.destination);
        } catch {
          return;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.master && this.ctx) {
        this.master.gain.setValueAtTime(this.enabled ? 0.42 : 0, this.ctx.currentTime);
      }
      if (window.BioSave) {
        const s = window.BioSave.load();
        s.soundEnabled = this.enabled;
        window.BioSave.save(s);
      }
      return this.enabled;
    }

    tone(type, f1, f2, dur, vol = 0.16, delay = 0) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.ctx) return;
      try {
        const now = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f1, now);
        if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f2), now + dur);
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(this.filter);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      } catch {}
    }

    click() { this.tone('triangle', 620, 380, 0.05, 0.12); }
    hit() { this.tone('triangle', 220, 110, 0.05, 0.09); }
    zap() { this.tone('square', 960, 280, 0.065, 0.075); }
    bubble() { this.tone('sine', 420, 880, 0.075, 0.12); }
    dash() { this.tone('triangle', 340, 740, 0.11, 0.14); }
    buzz() { this.tone('sawtooth', 165, 95, 0.22, 0.2); }
    siren() { [760, 960, 760, 960].forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.18, i * 0.17)); }

    gem() {
      const pitch = 540 + Math.min(10, this.xpPitch) * 48;
      this.tone('sine', pitch, pitch * 1.15, 0.07, 0.11);
      this.xpPitch += 1;
      clearTimeout(this.xpTimer);
      this.xpTimer = setTimeout(() => { this.xpPitch = 0; }, 550);
    }

    levelUp() {
      [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.18, i * 0.055));
    }

    evo() {
      [440, 554, 659, 880, 1108].forEach((f, i) => this.tone('sine', f, f * 1.02, 0.26, 0.2, i * 0.07));
    }

    chest() {
      [587, 740, 880, 1175].forEach((f, i) => this.tone('sine', f, f, 0.24, 0.2, i * 0.065));
    }

    tinnitus(ms = 1800) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.ctx) return;
      try {
        this.clearTinnitus();
        const now = this.ctx.currentTime;
        this.filter.frequency.setTargetAtTime(520, now, 0.08);
        this.tinOsc = this.ctx.createOscillator();
        this.tinGain = this.ctx.createGain();
        this.tinOsc.type = 'sine';
        this.tinOsc.frequency.value = 3400;
        this.tinGain.gain.setValueAtTime(0.06, now);
        this.tinOsc.connect(this.tinGain);
        this.tinGain.connect(this.master);
        this.tinOsc.start(now);
        this.tinTimer = setTimeout(() => this.clearTinnitus(), ms);
      } catch {}
    }

    clearTinnitus() {
      clearTimeout(this.tinTimer);
      this.tinTimer = null;
      if (this.filter && this.ctx) {
        try { this.filter.frequency.setTargetAtTime(20000, this.ctx.currentTime, 0.12); } catch {}
      }
      if (this.tinOsc) {
        try { this.tinOsc.stop(); this.tinOsc.disconnect(); } catch {}
        this.tinOsc = null;
      }
      if (this.tinGain) {
        try { this.tinGain.disconnect(); } catch {}
        this.tinGain = null;
      }
    }
  }

  window.BioAudio = new BioAudio();
})();
