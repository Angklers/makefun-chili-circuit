// Tiny WebAudio synth: engine hum, item jingles, countdown beeps and a
// cheerful marimba-ish loop. Everything is generated, no audio files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.noteIndex = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter); sub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start();
    this.engineSub = sub;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  engine(speedRatio, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 55 + Math.abs(speedRatio) * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 : 0, t, 0.1);
  }

  tone(freq, dur, type = 'sine', vol = 0.18, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.12, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const gain = this.ctx.createGain(); gain.gain.value = vol;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 1400;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  beep(final) { this.tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.12); }
  pickup() { this.tone(660, 0.12, 'triangle', 0.2); this.tone(990, 0.18, 'triangle', 0.2, null, 0.08); }
  boost() { this.noise(0.5, 0.16); this.tone(300, 0.5, 'sawtooth', 0.08, 900); }
  spin() { this.tone(700, 0.6, 'square', 0.12, 140); }
  shield() { this.tone(520, 0.3, 'sine', 0.18, 780); }
  bump() { this.noise(0.12, 0.14); this.tone(120, 0.15, 'sine', 0.2, 60); }
  lap(final) {
    const notes = final ? [523, 659, 784, 1046] : [659, 784];
    notes.forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.2, null, i * 0.11));
  }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.32, 'triangle', 0.22, null, i * 0.14));
  }

  // Light pentatonic loop while racing; called every frame with dt.
  music(dt, active) {
    if (!this.ctx || !active || this.muted) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.24;
    const scale = [523, 587, 659, 784, 880, 784, 659, 587];
    const bass = [131, 131, 175, 196];
    const i = this.noteIndex++;
    if (i % 2 === 0) this.tone(scale[i % scale.length], 0.2, 'triangle', 0.05);
    if (i % 8 === 0) this.tone(bass[(i / 8) % bass.length], 0.5, 'sine', 0.09);
  }
}
