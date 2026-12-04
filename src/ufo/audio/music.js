// UFO: SECTOR 94 — Procedural 1994 X-COM Dark-Synth Ambient Soundtrack (Web Audio API)
// Moody minor-key bass ostinato + eerie sci-fi night pad + subtle UFO radar sonar pings

class DarkSynthMusic {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.playing = false;
    this.enabled = true;
    this.mood = 'combat'; // 'hq' | 'combat' | 'alert'
    this.step = 0;
    this.timerId = null;
    this.padOscs = [];
  }

  _ensureCtx() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.11; // Subtle atmospheric mix under SFX!
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isPlaying() {
    return this.playing && this.enabled;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) {
      this.stop();
    } else {
      this.start();
    }
  }

  setMood(nextMood = 'combat') {
    if (this.mood === nextMood) return;
    this.mood = nextMood;
    if (this.playing && this.enabled) {
      this.stop();
      this.start();
    }
  }

  start() {
    if (!this.enabled || this.playing) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    this.playing = true;
    this._startNightPad();

    const MOODS = {
      hq: {
        stepMs: 390, // Slower, investigatory 1994 Geoscape / X-Files suspense (~77 BPM)
        bass: [
          73.42, 0, 0, 0, 82.41, 0, 0, 0,
          65.41, 0, 0, 0, 69.3, 0, 0, 0,
          73.42, 0, 0, 87.31, 0, 0, 82.41, 0,
          65.41, 0, 0, 0, 0, 0, 0, 0,
        ],
        lead: [
          0, 0, 587.33, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 523.25, 0, 0, 0,
          0, 0, 659.25, 0, 0, 0, 587.33, 0,
          0, 0, 0, 0, 440.0, 0, 0, 0,
        ],
        leadChance: 0.78,
        bassDur: 0.42,
      },
      combat: {
        stepMs: 326, // Classic 1994 Battlescape D-minor / Phrygian pulse (92 BPM)
        bass: [
          73.42, 0, 73.42, 77.78, 0, 73.42, 87.31, 0,
          73.42, 0, 69.3, 0, 73.42, 0, 65.41, 0,
          73.42, 0, 73.42, 87.31, 0, 82.41, 77.78, 0,
          73.42, 0, 65.41, 0, 69.3, 0, 0, 0,
        ],
        lead: [
          0, 0, 0, 0, 587.33, 0, 622.25, 0,
          0, 0, 0, 0, 0, 0, 554.37, 0,
          0, 0, 0, 0, 0, 0, 440.0, 0,
          466.16, 0, 0, 0, 0, 0, 0, 0,
        ],
        leadChance: 0.72,
        bassDur: 0.27,
      },
      alert: {
        stepMs: 238, // Urgent Red-Alert pulse (~126 BPM) for Base Defense, Bunker 1962 & Interceptions!
        bass: [
          73.42, 73.42, 0, 77.78, 73.42, 0, 87.31, 77.78,
          73.42, 73.42, 0, 65.41, 69.3, 0, 73.42, 0,
          87.31, 87.31, 0, 82.41, 77.78, 0, 73.42, 65.41,
          73.42, 0, 77.78, 73.42, 69.3, 65.41, 73.42, 0,
        ],
        lead: [
          587.33, 0, 0, 622.25, 0, 0, 698.46, 0,
          587.33, 0, 554.37, 0, 0, 0, 440.0, 0,
          698.46, 0, 0, 659.25, 0, 0, 622.25, 0,
          587.33, 0, 0, 0, 466.16, 0, 0, 0,
        ],
        leadChance: 0.84,
        bassDur: 0.19,
      },
    };
    const cfg = MOODS[this.mood] || MOODS.combat;

    const tick = () => {
      if (!this.playing || !this.ctx) return;
      const idx = this.step % cfg.bass.length;
      const bassFreq = cfg.bass[idx];
      const leadFreq = cfg.lead[idx];

      if (bassFreq > 0) {
        this._playBassNote(bassFreq, cfg.bassDur);
      }
      if (leadFreq > 0 && Math.random() < cfg.leadChance) {
        this._playEeriePing(leadFreq, this.mood === 'alert' ? 0.35 : 0.75, this.mood === 'alert' ? 0.12 : 0.14);
      }
      if (idx === 0 && Math.random() < 0.55) {
        this._playEeriePing(1174.66, 0.45, 0.045);
      }

      this.step = (this.step + 1) % 256;
    };

    tick();
    this.timerId = window.setInterval(tick, cfg.stepMs);
  }

  _startNightPad() {
    if (!this.ctx || !this.masterGain) return;
    this._stopNightPad();

    // Warm dark detuned D-minor drone pad filtered softly
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.24;
    filter.connect(padGain);
    padGain.connect(this.masterGain);

    const freqs = [146.83, 174.61, 220.0]; // D3, F3, A3
    freqs.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f + (i - 1) * 0.4;
      osc.connect(filter);
      osc.start();
      this.padOscs.push({ osc, filter, padGain });
    });
  }

  _stopNightPad() {
    for (const item of this.padOscs) {
      try {
        item.osc.stop();
        item.osc.disconnect();
      } catch {
        // Ignore already stopped oscillators
      }
    }
    this.padOscs = [];
  }

  _playBassNote(freq, duration) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _playEeriePing(freq, duration, peak = 0.14) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.992, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  stop() {
    this.playing = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this._stopNightPad();
  }
}

export const music = new DarkSynthMusic();
