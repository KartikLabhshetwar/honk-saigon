import type { Track } from './levels';
import type { PersonaId } from './personas';

export type BarkMood = 'happy' | 'scared' | 'angry' | 'neutral';

const MUTE_KEY = 'honk-saigon-muted';
const MUSIC_GAIN = 0.55;
const MUSIC_FADE = 1.6;
const BASE = `${import.meta.env.BASE_URL}audio/`;

const SFX = {
  horn: 'sfx/horn.mp3',
  engine: 'sfx/engine.mp3',
  crashMetal1: 'sfx/crash-metal-1.mp3',
  crashMetal2: 'sfx/crash-metal-2.mp3',
  crashPlastic1: 'sfx/crash-plastic-1.mp3',
  crashPlastic2: 'sfx/crash-plastic-2.mp3',
  coins: 'sfx/coins.mp3',
  register: 'sfx/register.mp3',
  whoosh: 'sfx/whoosh.mp3',
  click: 'sfx/click.mp3',
  ambDay: 'sfx/ambience-day.mp3',
  ambNight: 'sfx/ambience-night.mp3',
  rain: 'sfx/rain.mp3',
  beep: 'sfx/beep.mp3',
  pickup: 'sfx/pickup.mp3',
  drop: 'sfx/fail-chime.mp3',
  win: 'sfx/level-complete.mp3',
  lose: 'sfx/level-fail.mp3',
  voiceF: 'voice/voice-female.mp3',
  voiceM: 'voice/voice-male.mp3',
} as const;

type SfxName = keyof typeof SFX;

interface Voice {
  file: SfxName;
  rate: number;
  syllables: number;
  gap: number;
}

const VOICES: Record<PersonaId, Voice> = {
  aunty: { file: 'voiceF', rate: 1.08, syllables: 4, gap: 0.13 },
  student: { file: 'voiceM', rate: 1.18, syllables: 3, gap: 0.15 },
  business: { file: 'voiceM', rate: 0.86, syllables: 2, gap: 0.2 },
  grandma: { file: 'voiceF', rate: 0.84, syllables: 2, gap: 0.24 },
  tourist: { file: 'voiceF', rate: 1.3, syllables: 3, gap: 0.14 },
  chef: { file: 'voiceM', rate: 0.97, syllables: 3, gap: 0.16 },
};

const MOODS: Record<BarkMood, { rate: number; vol: number; tempo: number }> = {
  happy: { rate: 1.12, vol: 0.8, tempo: 1 },
  scared: { rate: 1.32, vol: 0.9, tempo: 0.7 },
  angry: { rate: 0.88, vol: 1, tempo: 0.85 },
  neutral: { rate: 1, vol: 0.7, tempo: 1.1 },
};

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

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

interface MusicVoice {
  track: Track;
  gain: GainNode;
  src?: AudioBufferSourceNode;
}

export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private bus?: GainNode;
  private musicBus?: GainNode;
  private duckGain?: GainNode;
  private pending = new Map<string, Promise<AudioBuffer | null>>();
  private buffers = new Map<string, AudioBuffer>();
  private music?: MusicVoice;
  private wantTrack?: Track;
  private isMuted = readMuted();
  private musicVolume = 1;
  private engineSrc?: AudioBufferSourceNode;
  private engineGain?: GainNode;
  private rainGain?: GainNode;
  private dayGain?: GainNode;
  private nightGain?: GainNode;
  private lastBark = 0;

  start() {
    if (this.ctx) return void this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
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

    this.engineGain = this.loopGain();
    this.rainGain = this.loopGain();
    this.dayGain = this.loopGain();
    this.nightGain = this.loopGain();
    void this.loop('engine', this.engineGain).then((src) => (this.engineSrc = src));
    void this.loop('rain', this.rainGain);
    void this.loop('ambDay', this.dayGain);
    void this.loop('ambNight', this.nightGain);
    for (const name of Object.keys(SFX) as SfxName[]) void this.load(SFX[name]);
    if (this.wantTrack) this.playMusic(this.wantTrack);
    if (import.meta.env.DEV) (globalThis as { honkAudio?: Sfx }).honkAudio = this;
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

  playMusic(track: Track) {
    this.wantTrack = track;
    if (!this.ctx || !this.musicBus || this.music?.track === track) return;
    this.fadeOutMusic();
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.musicBus);
    const voice: MusicVoice = { track, gain };
    this.music = voice;
    void this.load(`music/${track}.mp3`).then((buf) => {
      if (!buf || this.music !== voice) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gain);
      src.start();
      voice.src = src;
      gain.gain.setTargetAtTime(1, ctx.currentTime, MUSIC_FADE / 3);
    });
  }

  stopMusic() {
    this.wantTrack = undefined;
    this.fadeOutMusic();
  }

  setEngine(speed: number, on: boolean) {
    if (!this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, Math.abs(speed) / 19);
    this.engineSrc?.playbackRate.setTargetAtTime(0.85 + s * 0.9, t, 0.1);
    this.engineGain.gain.setTargetAtTime(on ? 0.16 + s * 0.2 : 0, t, 0.15);
  }

  setRain(on: boolean) {
    if (this.ctx && this.rainGain) this.rainGain.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.8);
  }

  setAmbience(on: boolean, night: boolean) {
    if (!this.ctx || !this.dayGain || !this.nightGain) return;
    const t = this.ctx.currentTime;
    this.dayGain.gain.setTargetAtTime(on && !night ? 0.45 : 0, t, 0.8);
    this.nightGain.gain.setTargetAtTime(on && night ? 0.45 : 0, t, 0.8);
  }

  honk() {
    this.duck(0.5);
    this.play('horn', 0.9, 0.97 + Math.random() * 0.06);
  }

  chime(up: boolean) {
    this.duck(0.5);
    if (up) this.play('pickup', 0.6);
    else this.play('drop', 0.6);
  }

  coin() {
    this.play('register', 0.75);
    this.play('coins', 0.55, 1, 0.12);
  }

  nearMiss(step = 1) {
    const up = 2 ** ((step - 1) / 6);
    this.play('whoosh', 0.6, (0.9 + Math.random() * 0.1) * up);
    if (step > 1) this.play('beep', 0.35, up, 0.04);
  }

  chainCash() {
    this.play('coins', 0.5, 1.15);
  }

  /** Rattle of a steel shop shutter. */
  shutter() {
    const buf = this.buffers.get(SFX.crashMetal2);
    if (!this.ctx || !this.bus || !buf) return;
    for (let i = 0; i < 9; i++) this.grain(buf, i * 0.034, 0.01, 0.07, 1.7 + (i % 3) * 0.16, 0.16);
  }

  uiClick() {
    this.play('click', 0.6);
  }

  levelComplete() {
    this.duck(2.2);
    this.play('win', 0.85);
  }

  levelFail() {
    this.duck(2.4);
    this.play('lose', 0.85);
  }

  countdown(final: boolean) {
    if (final) this.play('beep', 0.7, 1.5);
    else this.play('beep', 0.55);
  }

  crash() {
    this.play(pick<SfxName>(['crashMetal1', 'crashMetal2']), 0.9, 0.9 + Math.random() * 0.2);
    this.play(pick<SfxName>(['crashPlastic1', 'crashPlastic2']), 0.7, 0.9 + Math.random() * 0.25, 0.03);
  }

  bark(id: PersonaId, mood: BarkMood) {
    if (!this.ctx || !this.bus) return;
    const voice = VOICES[id];
    const feel = MOODS[mood];
    const buf = this.buffers.get(SFX[voice.file]);
    if (!buf || this.ctx.currentTime - this.lastBark < 0.5) return;
    this.lastBark = this.ctx.currentTime;
    const gap = voice.gap * feel.tempo;
    const count = Math.max(1, Math.min(voice.syllables, Math.floor(0.75 / gap)));
    for (let i = 0; i < count; i++) {
      const rate = voice.rate * feel.rate * (0.92 + Math.random() * 0.16) * (i === count - 1 && mood !== 'angry' ? 1.08 : 1);
      const len = gap * 0.9 * rate;
      const offset = Math.random() * Math.max(0, buf.duration - len);
      this.grain(buf, i * gap, offset, len, rate, feel.vol);
    }
  }

  private loopGain(): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = 0;
    g.connect(this.bus!);
    return g;
  }

  private async loop(name: SfxName, gain: GainNode): Promise<AudioBufferSourceNode | undefined> {
    const buf = await this.load(SFX[name]);
    if (!buf || !this.ctx) return undefined;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    src.start(0, Math.random() * buf.duration);
    return src;
  }

  private load(path: string): Promise<AudioBuffer | null> {
    const cached = this.pending.get(path);
    if (cached) return cached;
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const job = fetch(BASE + path)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((data) => (data ? ctx.decodeAudioData(data) : null))
      .then((buf) => {
        if (buf) this.buffers.set(path, buf);
        return buf;
      })
      .catch(() => null);
    this.pending.set(path, job);
    return job;
  }

  private play(name: SfxName, vol: number, rate = 1, at = 0) {
    if (!this.ctx || !this.bus) return;
    const buf = this.buffers.get(SFX[name]);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.bus);
    src.onended = () => g.disconnect();
    src.start(this.ctx.currentTime + at);
  }

  private grain(buf: AudioBuffer, at: number, offset: number, len: number, rate: number, vol: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const dur = len / rate;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(g).connect(this.bus!);
    src.onended = () => g.disconnect();
    src.start(t, offset, len);
  }

  private fadeOutMusic() {
    const old = this.music;
    this.music = undefined;
    if (!old || !this.ctx) return;
    const t = this.ctx.currentTime;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setTargetAtTime(0, t, MUSIC_FADE / 4);
    old.src?.stop(t + MUSIC_FADE * 1.5);
    setTimeout(() => old.gain.disconnect(), MUSIC_FADE * 1600);
  }

  private duck(hold: number) {
    if (!this.ctx || !this.duckGain) return;
    const g = this.duckGain.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.35, t, 0.03);
    g.setTargetAtTime(1, t + hold, 0.2);
  }
}
