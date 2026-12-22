import { Music, type TrackName } from './music';

const MUTE_KEY = 'honk-saigon-muted';
const MUSIC_GAIN = 0.22;

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(m: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    return;
  }
}

export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private bus?: GainNode;
  private musicBus?: GainNode;
  private duckGain?: GainNode;
  private music?: Music;
  private wantTrack?: TrackName;
  private isMuted = readMuted();
  private musicVolume = 1;
  private engine?: OscillatorNode;
  private engineGain?: GainNode;
  private rainGain?: GainNode;
  private noise?: AudioBuffer;

  start() {
    if (this.ctx) return void this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.master = ctx.createGain();
    this.master.gain.value = this.isMuted ? 0 : 1;
    this.master.connect(ctx.destination);
    this.bus = ctx.createGain();
    this.bus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = MUSIC_GAIN * this.musicVolume;
    this.duckGain = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.musicBus.connect(this.duckGain).connect(comp).connect(this.master);
    this.music = new Music(ctx, this.musicBus, this.noise);
    if (this.wantTrack) this.music.play(this.wantTrack);

    this.engine = ctx.createOscillator();
    this.engine.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engine.connect(filter).connect(this.engineGain).connect(this.bus);
    this.engine.start();

    const rain = ctx.createBufferSource();
    rain.buffer = this.noise;
    rain.loop = true;
    const hiss = ctx.createBiquadFilter();
    hiss.type = 'highpass';
    hiss.frequency.value = 1800;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(hiss).connect(this.rainGain).connect(this.bus);
    rain.start();
  }

  get muted(): boolean {
    return this.isMuted;
  }

  setMuted(m: boolean) {
    this.isMuted = m;
    writeMuted(m);
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  setMusicVolume(v: number) {
    this.musicVolume = Math.min(1, Math.max(0, v));
    if (this.ctx && this.musicBus) this.musicBus.gain.setTargetAtTime(MUSIC_GAIN * this.musicVolume, this.ctx.currentTime, 0.1);
  }

  playMusic(track: TrackName) {
    this.wantTrack = track;
    this.music?.play(track);
  }

  stopMusic() {
    this.wantTrack = undefined;
    this.music?.stop();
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

  private duck(hold: number) {
    if (!this.ctx || !this.duckGain) return;
    const g = this.duckGain.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.35, t, 0.03);
    g.setTargetAtTime(1, t + hold, 0.2);
  }

  private tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, glide = freq) {
    if (!this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    const t = ctx.currentTime + at;
    o.frequency.setValueAtTime(freq, t);
    if (glide !== freq) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol, t + dur - 0.03);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
    o.onended = () => g.disconnect();
  }

  private whoosh(dur: number, from: number, peak: number, vol: number) {
    if (!this.ctx || !this.bus || !this.noise) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(peak, t + dur * 0.45);
    f.frequency.exponentialRampToValueAtTime(from, t + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.7, t);
    pan.pan.linearRampToValueAtTime(0.7, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(pan).connect(g).connect(this.bus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
    src.onended = () => g.disconnect();
  }

  honk() {
    this.duck(0.4);
    for (const at of [0, 0.2]) {
      this.tone(415, at, 0.16, 'square', 0.07);
      this.tone(523, at, 0.16, 'square', 0.05);
    }
  }

  chime(up: boolean) {
    this.duck(0.35);
    const notes = up ? [523, 659, 784, 1047] : [440, 349, 262];
    notes.forEach((n, i) => this.tone(n, i * 0.09, 0.18, 'triangle', 0.12));
  }

  coin() {
    this.tone(1568, 0, 0.07, 'square', 0.05);
    this.tone(2093, 0.06, 0.28, 'triangle', 0.11);
    this.tone(3136, 0.06, 0.2, 'sine', 0.04);
    this.tone(2637, 0.14, 0.3, 'triangle', 0.08);
  }

  nearMiss() {
    this.whoosh(0.38, 350, 2600, 0.22);
  }

  uiClick() {
    this.tone(1250, 0, 0.06, 'sine', 0.08, 900);
  }

  levelComplete() {
    this.duck(1.1);
    [523, 659, 784].forEach((n, i) => this.tone(n, i * 0.11, 0.13, 'square', 0.05));
    this.tone(1047, 0.33, 0.6, 'triangle', 0.13);
    this.tone(784, 0.33, 0.6, 'triangle', 0.08);
    this.tone(659, 0.33, 0.6, 'square', 0.03);
  }

  levelFail() {
    this.duck(1.3);
    [392, 370, 349].forEach((n, i) => this.tone(n, i * 0.24, 0.22, 'triangle', 0.12));
    this.tone(330, 0.72, 0.6, 'triangle', 0.12, 262);
  }

  countdown(final: boolean) {
    if (final) this.tone(1760, 0, 0.35, 'square', 0.07);
    else this.tone(880, 0, 0.12, 'square', 0.06);
  }

  crash() {
    if (!this.ctx || !this.noise || !this.bus) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    src.connect(f).connect(g).connect(this.bus);
    src.start(t);
    src.stop(t + 0.4);
    src.onended = () => g.disconnect();
  }
}
