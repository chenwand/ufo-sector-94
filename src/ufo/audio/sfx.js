// UFO: SECTOR 94 — Cinematic Layered 1994 Tactical Audio Engine (Web Audio API)
// Features: Night-field Convolver Reverb, Master Dynamics Compressor, Surface-aware footsteps,
// Multi-stage reload/grenade/debris SFX, organic pitch jitter, and rural night ambience.

function jitter(value, pct = 0.08) {
  return value * (1 + (Math.random() * 2 - 1) * pct);
}

class TacticalAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.dryBus = null;
    this.reverbBus = null;
    this.noiseBuffer = null;
    this.muted = false;

    // Night farm ambience nodes
    this.ambienceActive = false;
    this.windNode = null;
    this.windGain = null;
    this.cricketTimer = null;

    // Optional external audio overrides (e.g. Howler/HTMLAudio if user drops files in public/ufo-audio/)
    this.customOverrides = new Map();
  }

  unlock() {
    const ctx = this.ensureCtx();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  registerOverride(name, audioUrl) {
    this.customOverrides.set(name, audioUrl);
  }

  _tryCustom(name) {
    if (this.muted || !this.customOverrides.has(name)) return false;
    try {
      const a = new Audio(this.customOverrides.get(name));
      a.volume = 0.7;
      a.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master compressor so explosions & heavy cannon punch hard without clipping!
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;

      this.master = ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(comp);
      comp.connect(ctx.destination);

      // Dry bus
      this.dryBus = ctx.createGain();
      this.dryBus.gain.value = 1.0;
      this.dryBus.connect(this.master);

      // Procedural night-field stereo Convolver Reverb (open rural night valley echo!)
      const convolver = ctx.createConvolver();
      convolver.buffer = this._createNightImpulse(ctx, 1.15, 2.8);
      const reverbFilter = ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.value = 2100;
      this.reverbBus = ctx.createGain();
      this.reverbBus.gain.value = 0.28;
      this.reverbBus.connect(convolver);
      convolver.connect(reverbFilter);
      reverbFilter.connect(this.master);

      // Reusable 2-second white noise buffer
      this.noiseBuffer = this._createNoiseBuffer(ctx, 2.0);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _createNoiseBuffer(ctx, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _createNightImpulse(ctx, duration, decay) {
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return buf;
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.muted) {
      this.stopAmbience();
    } else if (this.ctx) {
      this.startAmbience();
    }
  }

  isMuted() {
    return this.muted;
  }

  // Core layered primitives
  _noise({ duration, volume = 0.2, freq = 1200, freqEnd = null, q = 1, type = 'lowpass', delay = 0, wet = 0.2 }) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime + delay;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = jitter(1.0, 0.08);

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);

    if (wet > 0) {
      const wetGain = ctx.createGain();
      wetGain.gain.value = wet;
      gain.connect(wetGain);
      wetGain.connect(this.reverbBus);
    }

    const offset = Math.random() * Math.max(0.01, this.noiseBuffer.duration - duration - 0.05);
    src.start(now, offset, duration + 0.02);
  }

  _tone({ freqStart, freqEnd = freqStart, duration, type = 'square', volume = 0.14, delay = 0, wet = 0.15, filterFreq = null }) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    let lastNode = osc;
    if (filterFreq) {
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(filterFreq, now);
      osc.connect(flt);
      lastNode = flt;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.01, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    lastNode.connect(gain);
    gain.connect(this.dryBus);

    if (wet > 0) {
      const wetGain = ctx.createGain();
      wetGain.gain.value = wet;
      gain.connect(wetGain);
      wetGain.connect(this.reverbBus);
    }

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  // ============================================================
  // NIGHT FARM AMBIENCE (Soft Midnight Wind + Distant Crickets)
  // ============================================================
  startAmbience() {
    if (this.muted || this.ambienceActive) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;

    this.ambienceActive = true;

    // Gentle filtered night breeze loop
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 240;
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.value = 0.032;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();

    this.windNode = src;
    this.windGain = gain;

    // Occasional distant rural night cricket chirps
    const scheduleCricket = () => {
      if (!this.ambienceActive) return;
      const delayMs = 2800 + Math.random() * 4800;
      this.cricketTimer = window.setTimeout(() => {
        if (!this.ambienceActive || this.muted) return;
        const baseFreq = jitter(4150, 0.05);
        const pulses = Math.random() < 0.5 ? 3 : 4;
        for (let i = 0; i < pulses; i++) {
          this._tone({
            freqStart: baseFreq,
            freqEnd: baseFreq * 0.97,
            duration: 0.038,
            type: 'sine',
            volume: 0.014,
            delay: i * 0.068,
            wet: 0.55,
          });
        }
        scheduleCricket();
      }, delayMs);
    };
    scheduleCricket();
  }

  stopAmbience() {
    this.ambienceActive = false;
    if (this.cricketTimer) {
      clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    if (this.windNode) {
      try {
        this.windNode.stop();
        this.windNode.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.windNode = null;
    }
  }

  // ============================================================
  // TACTICAL MOVEMENT & SURFACE-AWARE FOOTSTEPS
  // ============================================================
  playStep(terrain = 'grass') {
    if (this._tryCustom(`step_${terrain}`)) return;

    if (terrain === 'ufo_floor' || terrain === 'skyranger') {
      // Crisp metallic boot clank on alien alloy / Skyranger deck!
      this._noise({ duration: 0.045, volume: 0.1, freq: jitter(2200, 0.12), q: 3.2, type: 'bandpass', wet: 0.35 });
      this._tone({ freqStart: jitter(960, 0.09), freqEnd: 520, duration: 0.05, type: 'triangle', volume: 0.055, wet: 0.3 });
      this._tone({ freqStart: jitter(145, 0.1), freqEnd: 70, duration: 0.045, type: 'sine', volume: 0.09, wet: 0.1 });
    } else if (terrain === 'wood_floor') {
      // Hollow barn plank thump + faint wood creak
      this._tone({ freqStart: jitter(165, 0.1), freqEnd: 82, duration: 0.065, type: 'triangle', volume: 0.11, wet: 0.28 });
      this._noise({ duration: 0.05, volume: 0.08, freq: jitter(520, 0.15), q: 2.0, type: 'bandpass', wet: 0.25 });
    } else {
      // Soft night grass / farm dirt crunch
      this._noise({ duration: 0.068, volume: 0.09, freq: jitter(780, 0.14), freqEnd: 320, q: 1.2, type: 'bandpass', wet: 0.12 });
      this._tone({ freqStart: jitter(95, 0.1), freqEnd: 48, duration: 0.045, type: 'sine', volume: 0.075, wet: 0.05 });
    }
  }

  playKneel() {
    // Tactical gear cloth rustle + soft boot plant
    this._noise({ duration: 0.13, volume: 0.09, freq: 950, freqEnd: 420, type: 'bandpass', wet: 0.12 });
    this._tone({ freqStart: 120, freqEnd: 65, duration: 0.07, type: 'sine', volume: 0.09, delay: 0.05, wet: 0.08 });
  }

  playUiClick() {
    this._tone({ freqStart: 780, freqEnd: 540, duration: 0.038, type: 'square', volume: 0.055, wet: 0.05 });
  }

  // ============================================================
  // LAYERED WEAPONS & MULTI-STAGE RELOAD
  // ============================================================
  playRifle() {
    if (this._tryCustom('rifle')) return;
    // Mechanical click + supersonic crack + punchy low thump + rural night valley echo
    this._noise({ duration: 0.035, volume: 0.28, freq: jitter(3400, 0.08), type: 'highpass', wet: 0.35 });
    this._noise({ duration: 0.17, volume: 0.3, freq: jitter(1850, 0.1), freqEnd: 420, q: 1.1, type: 'bandpass', wet: 0.55 });
    this._tone({ freqStart: jitter(185, 0.08), freqEnd: 44, duration: 0.11, type: 'sawtooth', volume: 0.22, wet: 0.25 });
  }

  playCannon() {
    if (this._tryCustom('cannon')) return;
    // Thunderous heavy AP autocannon boom + metallic barrel ring + big valley reverb!
    this._noise({ duration: 0.38, volume: 0.42, freq: jitter(780, 0.08), freqEnd: 180, type: 'lowpass', wet: 0.72 });
    this._noise({ duration: 0.08, volume: 0.32, freq: 2400, type: 'bandpass', wet: 0.45 });
    this._tone({ freqStart: jitter(128, 0.06), freqEnd: 26, duration: 0.3, type: 'sawtooth', volume: 0.34, wet: 0.4 });
    this._tone({ freqStart: 560, freqEnd: 290, duration: 0.18, type: 'triangle', volume: 0.1, delay: 0.02, wet: 0.5 });
  }

  playLaser() {
    if (this._tryCustom('laser')) return;
    // Sci-fi X-COM prototype laser snap + harmonic whine
    this._tone({ freqStart: jitter(2350, 0.06), freqEnd: 280, duration: 0.19, type: 'sawtooth', volume: 0.17, wet: 0.42 });
    this._tone({ freqStart: jitter(1280, 0.06), freqEnd: 170, duration: 0.16, type: 'square', volume: 0.1, wet: 0.35 });
    this._noise({ duration: 0.09, volume: 0.13, freq: 4200, type: 'highpass', wet: 0.3 });
  }

  playPlasma() {
    if (this._tryCustom('plasma')) return;
    // Iconic eerie 1994 X-COM alien plasma bolt warble + sizzling discharge!
    this._tone({ freqStart: jitter(960, 0.07), freqEnd: 165, duration: 0.28, type: 'triangle', volume: 0.21, wet: 0.6 });
    this._tone({ freqStart: jitter(510, 0.07), freqEnd: 98, duration: 0.26, type: 'sawtooth', volume: 0.14, filterFreq: 1400, wet: 0.55 });
    this._noise({ duration: 0.15, volume: 0.14, freq: 2600, freqEnd: 900, type: 'bandpass', q: 2.4, wet: 0.5 });
  }

  playReload() {
    // 3-stage tactical rifle reload: mag release -> mag lock -> bolt rack!
    this._noise({ duration: 0.04, volume: 0.12, freq: 1900, type: 'bandpass', delay: 0, wet: 0.15 });
    this._tone({ freqStart: 420, freqEnd: 260, duration: 0.05, type: 'square', volume: 0.07, delay: 0, wet: 0.1 });

    this._noise({ duration: 0.045, volume: 0.15, freq: 2400, type: 'bandpass', delay: 0.15, wet: 0.18 });
    this._tone({ freqStart: 280, freqEnd: 520, duration: 0.05, type: 'triangle', volume: 0.09, delay: 0.15, wet: 0.15 });

    this._noise({ duration: 0.07, volume: 0.16, freq: 3100, freqEnd: 1600, type: 'bandpass', delay: 0.31, wet: 0.22 });
    this._tone({ freqStart: 780, freqEnd: 1120, duration: 0.06, type: 'sawtooth', volume: 0.07, delay: 0.31, wet: 0.2 });
  }

  // ============================================================
  // GRENADES, EXPLOSIONS, DESTRUCTIBLE DEBRIS & FLARES
  // ============================================================
  playThrow() {
    // Crisp arm whoosh
    this._noise({ duration: 0.16, volume: 0.12, freq: 520, freqEnd: 1450, q: 1.5, type: 'bandpass', wet: 0.15 });
  }

  playGrenadeBounce() {
    // Metallic grenade tink-tink on ground right before detonation!
    this._tone({ freqStart: 1680, freqEnd: 1420, duration: 0.045, type: 'triangle', volume: 0.09, delay: 0, wet: 0.3 });
    this._tone({ freqStart: 1840, freqEnd: 1520, duration: 0.035, type: 'triangle', volume: 0.06, delay: 0.085, wet: 0.3 });
  }

  playExplosion(big = false) {
    if (this._tryCustom('explosion')) return;
    const scale = big ? 1.25 : 1.0;
    // 1. Initial blinding shockwave crack
    this._noise({ duration: 0.07, volume: 0.42 * scale, freq: 2800, type: 'highpass', wet: 0.7 });
    // 2. Massive rolling lowpass fireball rumble
    this._noise({ duration: 0.92 * scale, volume: 0.5 * scale, freq: 520, freqEnd: 95, type: 'lowpass', wet: 0.85 });
    // 3. Sub-bass chest drop
    this._tone({ freqStart: 105, freqEnd: 18, duration: 0.68 * scale, type: 'sawtooth', volume: 0.34, wet: 0.45 });
    this._tone({ freqStart: 58, freqEnd: 16, duration: 0.78 * scale, type: 'triangle', volume: 0.3, delay: 0.03, wet: 0.4 });
    // 4. Falling shrapnel & rubble debris crackles
    for (let i = 0; i < 4; i++) {
      this._noise({
        duration: 0.08 + Math.random() * 0.07,
        volume: 0.14,
        freq: 900 + Math.random() * 1400,
        type: 'bandpass',
        q: 1.8,
        delay: 0.18 + i * 0.11,
        wet: 0.45,
      });
    }
  }

  playDestroyStructure(label = '') {
    const low = label.toLowerCase();
    if (low.includes('ovni') || low.includes('porta') || low.includes('reator')) {
      // Metallic alien alloy tearing + electric spark snap
      this._tone({ freqStart: 720, freqEnd: 180, duration: 0.28, type: 'sawtooth', volume: 0.15, wet: 0.55 });
      this._noise({ duration: 0.25, volume: 0.22, freq: 2200, freqEnd: 600, type: 'bandpass', q: 2.5, wet: 0.5 });
    } else if (low.includes('pedra') || low.includes('muro')) {
      // Heavy stone wall crumbling
      this._noise({ duration: 0.36, volume: 0.28, freq: 580, freqEnd: 190, type: 'lowpass', wet: 0.45 });
      this._tone({ freqStart: 110, freqEnd: 38, duration: 0.22, type: 'triangle', volume: 0.2, wet: 0.3 });
    } else {
      // Barn wood / fence / tree splintering crack!
      this._noise({ duration: 0.14, volume: 0.26, freq: 1650, freqEnd: 480, type: 'bandpass', q: 1.6, wet: 0.4 });
      this._noise({ duration: 0.18, volume: 0.2, freq: 920, freqEnd: 320, type: 'bandpass', delay: 0.07, wet: 0.35 });
    }
  }

  playFlareIgnite() {
    // Strike pop + sizzling magnesium chemical flare hiss
    this._tone({ freqStart: 480, freqEnd: 940, duration: 0.14, type: 'triangle', volume: 0.11, wet: 0.3 });
    this._noise({ duration: 0.52, volume: 0.18, freq: 3400, freqEnd: 1900, type: 'highpass', wet: 0.4 });
  }

  playFireBurn() {
    this._noise({ duration: 0.28, volume: 0.17, freq: 1350, freqEnd: 650, type: 'bandpass', wet: 0.25 });
    this._tone({ freqStart: 190, freqEnd: 92, duration: 0.2, type: 'sawtooth', volume: 0.11, wet: 0.2 });
  }

  // ============================================================
  // COMBAT IMPACTS, ALERTS, DOORS & MISSION STINGS
  // ============================================================
  playHit() {
    this._noise({ duration: 0.11, volume: 0.22, freq: jitter(1050, 0.12), type: 'bandpass', wet: 0.25 });
    this._tone({ freqStart: jitter(210, 0.1), freqEnd: 68, duration: 0.1, type: 'square', volume: 0.14, wet: 0.2 });
  }

  playAlienDeath() {
    // Iconic haunting descending Sectoid death screech
    this._tone({ freqStart: jitter(720, 0.06), freqEnd: 175, duration: 0.42, type: 'sawtooth', volume: 0.18, filterFreq: 1900, wet: 0.65 });
    this._tone({ freqStart: jitter(560, 0.06), freqEnd: 120, duration: 0.46, type: 'square', volume: 0.09, delay: 0.04, wet: 0.6 });
    this._noise({ duration: 0.25, volume: 0.1, freq: 1600, freqEnd: 400, type: 'bandpass', q: 3, delay: 0.05, wet: 0.5 });
  }

  playSoldierHurt() {
    this._tone({ freqStart: 250, freqEnd: 95, duration: 0.24, type: 'sawtooth', volume: 0.18, filterFreq: 850, wet: 0.3 });
    this._noise({ duration: 0.16, volume: 0.18, freq: 720, type: 'lowpass', wet: 0.25 });
    // Brief tactical radio static blip
    this._noise({ duration: 0.06, volume: 0.08, freq: 3200, type: 'highpass', delay: 0.14, wet: 0.1 });
  }

  playAlienSpotted() {
    // Classic tense 1994 military contact alert + brief radio static squelch!
    this._noise({ duration: 0.055, volume: 0.1, freq: 3000, type: 'highpass', wet: 0.1 });
    this._tone({ freqStart: 587.33, freqEnd: 587.33, duration: 0.09, type: 'sawtooth', volume: 0.12, delay: 0.02, filterFreq: 1500, wet: 0.4 });
    this._tone({ freqStart: 440, freqEnd: 415, duration: 0.26, type: 'sawtooth', volume: 0.14, delay: 0.12, filterFreq: 1300, wet: 0.55 });
  }

  playReactionAlert() {
    this._tone({ freqStart: 920, freqEnd: 920, duration: 0.065, type: 'square', volume: 0.12, delay: 0, wet: 0.2 });
    this._tone({ freqStart: 1244, freqEnd: 1244, duration: 0.09, type: 'square', volume: 0.13, delay: 0.075, wet: 0.28 });
  }

  playDoor() {
    // Pneumatic alien airlock hiss + hydraulic slide
    this._noise({ duration: 0.3, volume: 0.16, freq: 2800, freqEnd: 1400, type: 'bandpass', q: 1.8, wet: 0.4 });
    this._tone({ freqStart: 240, freqEnd: 460, duration: 0.22, type: 'triangle', volume: 0.11, wet: 0.35 });
  }

  playHeal() {
    this._noise({ duration: 0.14, volume: 0.09, freq: 2600, type: 'highpass', wet: 0.2 });
    this._tone({ freqStart: 440, freqEnd: 660, duration: 0.12, type: 'sine', volume: 0.13, delay: 0.02, wet: 0.35 });
    this._tone({ freqStart: 660, freqEnd: 880, duration: 0.18, type: 'sine', volume: 0.13, delay: 0.12, wet: 0.4 });
  }

  playPsionic() {
    // Eerie 1994 telepathic sine/saw sweep
    this._tone({ freqStart: 780, freqEnd: 190, duration: 0.42, type: 'sine', volume: 0.16, wet: 0.65 });
    this._tone({ freqStart: 410, freqEnd: 690, duration: 0.36, type: 'triangle', volume: 0.11, delay: 0.06, wet: 0.6 });
    this._noise({ duration: 0.28, volume: 0.06, freq: 1400, freqEnd: 600, type: 'bandpass', q: 4.5, wet: 0.5 });
  }

  playStun() {
    // Crisp high-voltage Stun Rod electric arc crackle
    this._noise({ duration: 0.16, volume: 0.2, freq: 3400, freqEnd: 1600, type: 'bandpass', q: 2.2, wet: 0.35 });
    this._tone({ freqStart: 1200, freqEnd: 240, duration: 0.14, type: 'sawtooth', volume: 0.14, wet: 0.3 });
    this._tone({ freqStart: 620, freqEnd: 180, duration: 0.18, type: 'square', volume: 0.09, delay: 0.05, wet: 0.25 });
  }

  playDropshipAlarm() {
    // Urgent twin cockpit klaxon + VTOL turbine spool-up
    this._tone({ freqStart: 580, freqEnd: 580, duration: 0.14, type: 'sawtooth', volume: 0.16, filterFreq: 1400, wet: 0.3 });
    this._tone({ freqStart: 760, freqEnd: 760, duration: 0.16, type: 'sawtooth', volume: 0.16, delay: 0.17, filterFreq: 1600, wet: 0.3 });
    this._noise({ duration: 0.55, volume: 0.14, freq: 220, freqEnd: 920, type: 'bandpass', q: 1.4, delay: 0.1, wet: 0.4 });
  }

  playPickup() {
    this._tone({ freqStart: 520, freqEnd: 780, duration: 0.08, type: 'triangle', volume: 0.12, wet: 0.25 });
    this._tone({ freqStart: 780, freqEnd: 1040, duration: 0.1, type: 'sine', volume: 0.11, delay: 0.07, wet: 0.3 });
  }

  playSmokeHiss() {
    // Pressurized tactical smoke canister pop + sustained hiss
    this._tone({ freqStart: 280, freqEnd: 90, duration: 0.06, type: 'triangle', volume: 0.14, wet: 0.2 });
    this._noise({ duration: 0.65, volume: 0.15, freq: 2400, freqEnd: 1100, type: 'bandpass', q: 1.1, delay: 0.04, wet: 0.45 });
  }

  playTurnChime() {
    // Subtle military comm squelch + crisp turn-ready tones
    this._noise({ duration: 0.04, volume: 0.07, freq: 2800, type: 'bandpass', wet: 0.1 });
    this._tone({ freqStart: 330, freqEnd: 330, duration: 0.09, type: 'triangle', volume: 0.11, delay: 0.03, wet: 0.3 });
    this._tone({ freqStart: 493.88, freqEnd: 493.88, duration: 0.15, type: 'triangle', volume: 0.12, delay: 0.12, wet: 0.35 });
  }

  playVictory() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) =>
      this._tone({ freqStart: n, freqEnd: n, duration: 0.24, type: 'triangle', volume: 0.15, delay: i * 0.13, wet: 0.55 })
    );
  }

  playDefeat() {
    const notes = [311.13, 277.18, 233.08, 174.61];
    notes.forEach((n, i) =>
      this._tone({ freqStart: n, freqEnd: n * 0.96, duration: 0.34, type: 'sawtooth', volume: 0.13, delay: i * 0.18, filterFreq: 900, wet: 0.6 })
    );
  }
}

export const sfx = new TacticalAudioEngine();
