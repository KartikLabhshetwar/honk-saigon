import type { Track } from './levels';

export class Sfx {
  private isMuted = localStorage.getItem('honk-saigon-muted') === '1';

  get muted() {
    return this.isMuted;
  }

  setMuted(m: boolean) {
    this.isMuted = m;
    localStorage.setItem('honk-saigon-muted', m ? '1' : '0');
    if (this.ctx) void (m ? this.ctx.suspend() : this.ctx.resume());
  }

  playMusic(track: Track) {
    void track;
  }

  stopMusic() {}

  coin() {
    this.chime(true);
  }

  nearMiss() {
    this.tone(880, 0, 0.12, 'triangle', 0.08);
  }

  uiClick() {
    this.tone(660, 0, 0.06, 'triangle', 0.06);
  }

  levelComplete() {
    [523, 659, 784, 1047, 1319].forEach((n, i) => this.tone(n, i * 0.12, 0.25, 'triangle', 0.12));
  }

  levelFail() {
    this.chime(false);
  }

  countdown(final: boolean) {
    this.tone(final ? 988 : 659, 0, final ? 0.35 : 0.15, 'square', 0.06);
  }

  private ctx?: AudioContext;
  private engine?: OscillatorNode;
  private engineGain?: GainNode;
  private rainGain?: GainNode;
  private noise?: AudioBuffer;

  start() {
    if (this.ctx) return void (this.isMuted || this.ctx.resume());
    const ctx = (this.ctx = new AudioContext());
    if (this.isMuted) void ctx.suspend();
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.engine = ctx.createOscillator();
    this.engine.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engine.connect(filter).connect(this.engineGain).connect(ctx.destination);
    this.engine.start();

    const rain = ctx.createBufferSource();
    rain.buffer = this.noise;
    rain.loop = true;
    const hiss = ctx.createBiquadFilter();
    hiss.type = 'highpass';
    hiss.frequency.value = 1800;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(hiss).connect(this.rainGain).connect(ctx.destination);
    rain.start();
  }

  setEngine(speed: number, on: boolean) {
    if (!this.ctx || !this.engine || !this.engineGain) return;
    const t = this.ctx.currentTime;
    this.engine.frequency.setTargetAtTime(48 + Math.abs(speed) * 6, t, 0.08);
    this.engineGain.gain.setTargetAtTime(on ? 0.035 + Math.abs(speed) * 0.002 : 0, t, 0.15);
  }

  setRain(on: boolean) {
    if (this.ctx && this.rainGain) this.rainGain.gain.setTargetAtTime(on ? 0.05 : 0, this.ctx.currentTime, 0.8);
  }

  private tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol, t + dur - 0.03);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  honk() {
    for (const at of [0, 0.2]) {
      this.tone(415, at, 0.16, 'square', 0.07);
      this.tone(523, at, 0.16, 'square', 0.05);
    }
  }

  chime(up: boolean) {
    const notes = up ? [523, 659, 784, 1047] : [440, 349, 262];
    notes.forEach((n, i) => this.tone(n, i * 0.09, 0.18, 'triangle', 0.12));
  }

  crash() {
    if (!this.ctx || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.4);
  }
}
