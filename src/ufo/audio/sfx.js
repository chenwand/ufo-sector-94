// Retro 1994 SoundBlaster-style Web Audio Synthesizer for UFO: SECTOR 94

class RetroSFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(m) {
    this.muted = Boolean(m);
  }

  isMuted() {
    return this.muted;
  }

  playNoise(duration, volume = 0.2, filterFreq = 1200, filterType = 'lowpass') {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  playTone(freqStart, freqEnd, duration, type = 'square', volume = 0.14, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playStep() {
    this.playNoise(0.055, 0.08, 420, 'lowpass');
  }

  playUiClick() {
    this.playTone(680, 520, 0.045, 'square', 0.07);
  }

  playRifle() {
    this.playNoise(0.14, 0.24, 1800, 'bandpass');
    this.playTone(180, 55, 0.1, 'sawtooth', 0.14);
  }

  playCannon() {
    this.playNoise(0.32, 0.34, 650, 'lowpass');
    this.playTone(120, 32, 0.25, 'sawtooth', 0.22);
  }

  playLaser() {
    this.playTone(1550, 260, 0.18, 'sawtooth', 0.14);
    this.playTone(980, 180, 0.15, 'square', 0.08);
  }

  playPlasma() {
    // Classic eerie 1994 X-COM alien plasma whine!
    this.playTone(920, 180, 0.24, 'triangle', 0.16);
    this.playTone(460, 110, 0.22, 'sawtooth', 0.11);
    this.playNoise(0.12, 0.08, 2200, 'highpass');
  }

  playExplosion() {
    this.playNoise(0.75, 0.44, 340, 'lowpass');
    this.playNoise(0.38, 0.24, 1450, 'bandpass');
    this.playTone(110, 20, 0.58, 'sawtooth', 0.28);
    this.playTone(58, 18, 0.65, 'triangle', 0.24, 0.04);
  }

  playFlareIgnite() {
    this.playNoise(0.32, 0.18, 2800, 'highpass');
    this.playTone(520, 920, 0.18, 'triangle', 0.1);
  }

  playFireBurn() {
    this.playNoise(0.24, 0.16, 1100, 'bandpass');
    this.playTone(170, 95, 0.18, 'sawtooth', 0.1);
  }

  playHit() {
    this.playNoise(0.1, 0.18, 900, 'bandpass');
    this.playTone(220, 80, 0.1, 'square', 0.12);
  }

  playAlienDeath() {
    // Classic 90s alien shriek descending
    this.playTone(640, 190, 0.32, 'sawtooth', 0.15);
    this.playTone(510, 140, 0.36, 'square', 0.08, 0.04);
  }

  playSoldierHurt() {
    this.playTone(240, 110, 0.22, 'sawtooth', 0.16);
    this.playNoise(0.14, 0.14, 600, 'lowpass');
  }

  playReactionAlert() {
    this.playTone(880, 880, 0.07, 'square', 0.12, 0);
    this.playTone(1174, 1174, 0.09, 'square', 0.12, 0.08);
  }

  playDoor() {
    this.playNoise(0.22, 0.12, 2400, 'bandpass');
    this.playTone(300, 480, 0.18, 'triangle', 0.09);
  }

  playHeal() {
    this.playTone(440, 660, 0.12, 'sine', 0.12, 0);
    this.playTone(660, 880, 0.16, 'sine', 0.12, 0.1);
  }

  playTurnChime() {
    this.playTone(330, 330, 0.09, 'triangle', 0.1, 0);
    this.playTone(440, 440, 0.14, 'triangle', 0.11, 0.09);
  }

  playVictory() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => this.playTone(n, n, 0.18, 'triangle', 0.14, i * 0.12));
  }

  playDefeat() {
    const notes = [311, 277, 233, 185];
    notes.forEach((n, i) => this.playTone(n, n, 0.26, 'sawtooth', 0.12, i * 0.16));
  }
}

export const sfx = new RetroSFX();
