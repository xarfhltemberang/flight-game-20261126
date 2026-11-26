// audio.js — every sound in the game is synthesised live with WebAudio.
// No audio files ship in the game: the engine hum is a detuned sawtooth pair
// through a low-pass filter, and the chimes are short sine envelopes.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOscA = null;
    this.engineOscB = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.muted = false;
    this._started = false;
  }

  // Browsers only allow audio after a user gesture; call from the first
  // keypress or click that starts the game.
  ensure() {
    if (this._started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineFilter.Q.value = 1.2;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOscA = this.ctx.createOscillator();
      this.engineOscA.type = 'sawtooth';
      this.engineOscA.frequency.value = 62;
      this.engineOscB = this.ctx.createOscillator();
      this.engineOscB.type = 'sawtooth';
      this.engineOscB.frequency.value = 62.7;
      this.engineOscA.connect(this.engineFilter);
      this.engineOscB.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOscA.start();
      this.engineOscB.start();
      this._started = true;
    } catch (err) {
      // Sound is garnish; a missing AudioContext must never stop the game.
      this.ctx = null;
    }
  }

  // Called every frame while flying: the hum follows throttle and speed.
  setEngine(throttle, speedNorm, airborne) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const target = airborne ? 0.05 + throttle * 0.075 + speedNorm * 0.02 : 0.0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.12);
    const freq = 52 + throttle * 58 + speedNorm * 26;
    this.engineOscA.frequency.setTargetAtTime(freq, t, 0.1);
    this.engineOscB.frequency.setTargetAtTime(freq * 1.011, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.15);
  }

  // A short two-note chime, up a major third, for flying a ring.
  ringChime() {
    this._tone(660, 0.14, 0.16);
    this._tone(880, 0.2, 0.16, 0.09);
  }

  // A warm three-note phrase for a mission leg completed.
  legFanfare() {
    this._tone(523.25, 0.12, 0.2);
    this._tone(659.25, 0.12, 0.2, 0.1);
    this._tone(783.99, 0.3, 0.22, 0.2);
  }

  // A soft touchdown thump.
  thud() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  // A low crunch for a crash.
  crash() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.6);
  }

  _tone(freq, delay, dur, gainValue = 0.18) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gainValue, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
