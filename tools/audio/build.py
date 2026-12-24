"""Render public/audio from the CC0 recordings listed in CREDITS.md, saved as <freesound id>.mp3, vcsl/*.wav and komiku/*.mp3: python3 tools/audio/build.py <raw_dir> [name ...]."""

import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from functools import partial
from pathlib import Path

import numpy as np

import engine

SR = 44100
OUT = Path(__file__).resolve().parents[2] / "public" / "audio"
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")

LOUDNESS = -16
BED = -23
PHRASE = 0.9
PAD = 0.1


@dataclass(frozen=True)
class Shot:
    """A single event: seconds `at` for `dur`, one more slice for each pair in `then`."""

    sid: str
    at: float
    dur: float
    low: int = 120
    out: float = 0.03
    wide: bool = False
    rate: str = "96k"
    then: tuple[tuple[float, float], ...] = ()
    high: int | None = None


@dataclass(frozen=True)
class Layer:
    """One recording in a bed, levelled in steps of `even` milliseconds. A mono one becomes wide with other seconds on the right."""

    sid: str
    at: float
    right: float | None = None
    gain: float = 0
    low: int = 90
    high: int = 15000
    even: int = 400


@dataclass(frozen=True)
class Bed:
    """A loop of `dur` seconds that nobody can hear start again."""

    layers: tuple[Layer, ...]
    dur: float
    fade: float = 2.0
    wide: bool = True
    rate: str = "96k"


@dataclass(frozen=True)
class Rev:
    """A loop of whole engine cycles, turned until it adds up with the loop it blends into."""

    sid: str
    at: float
    dur: float
    cycles: int
    back: bool = False
    like: str | None = None
    low: int = 45


SHOTS = {
    "sfx/horn.mp3": Shot("615566", 0.0, 0.7),
    "sfx/horn-jawa.mp3": Shot("378336", 0.93, 0.8, 300),
    "sfx/horn-simson.mp3": Shot("378351", 0.44, 0.66, 300),
    "sfx/horn-skoda.mp3": Shot("871628", 0.3, 0.46, 200),
    "sfx/horn-alfa.mp3": Shot("457425", 2.85, 0.6, 200, 0.12),
    "sfx/bell.mp3": Shot("188032", 0.0, 1.3, 600, 0.2, high=2800),
    "sfx/engine-start.mp3": Shot("574322", 8.56, 0.62, 60, 0.5, then=((11.4, 1.7),)),
    "sfx/crash-metal-1.mp3": Shot("151624", 0.0, 0.54, 140),
    "sfx/crash-metal-2.mp3": Shot("545692", 0.0, 0.58),
    "sfx/crash-plastic-1.mp3": Shot("566117", 0.0, 0.22),
    "sfx/crash-plastic-2.mp3": Shot("405655", 0.0, 0.3),
    "sfx/crash-body.mp3": Shot("504626", 0.36, 0.42, 35, 0.1),
    "sfx/crash-debris.mp3": Shot("703248", 0.0, 2.1, 150, 0.8, True),
    "sfx/bump.mp3": Shot("653107", 18.13, 0.34, 40, 0.15),
    "sfx/splash-1.mp3": Shot("207139", 1.1, 1.2, 90, 0.5),
    "sfx/splash-2.mp3": Shot("207139", 3.76, 1.2, 90, 0.5),
    "sfx/thunder-near-1.mp3": Shot("717907", 0.55, 11.0, 30, 4.0, True),
    "sfx/thunder-near-2.mp3": Shot("840628", 0.55, 7.0, 30, 3.0, True),
    "sfx/thunder-far-1.mp3": Shot("717890", 1.0, 12.0, 30, 4.0, True),
    "sfx/thunder-far-2.mp3": Shot("717890", 54.5, 12.0, 30, 4.0, True),
    "sfx/whistle-long.mp3": Shot("vcsl/Ball_Whistle_Main_BallWhistle_Long-001.wav", 0.0, 1.3, 900, 0.3),
    "sfx/whistle-short.mp3": Shot("vcsl/Ball_Whistle_Main_BallWhistle_Short-001.wav", 0.0, 0.5, 900, 0.25),
    "sfx/cheer.mp3": Shot("430046", 0.1, 5.2, 150, 2.2, True),
    "sfx/cheer-small.mp3": Shot("752709", 0.0, 2.9, 150, 0.6, True),
    "sfx/roar.mp3": Shot("528799", 3.6, 8.0, 150, 3.0, True),
    "sfx/air-horn.mp3": Shot("131930", 0.36, 1.9, 200, 0.1),
    "sfx/vuvuzela.mp3": Shot("557276", 0.36, 1.05, 200, 0.05),
    "sfx/firework-1.mp3": Shot("552699", 0.02, 3.0, 40, 1.6, True),
    "sfx/firework-2.mp3": Shot("455453", 3.5, 2.0, 40, 1.0, True),
    "sfx/dog-1.mp3": Shot("883754", 8.9, 0.85, 250, 0.1),
    "sfx/dog-2.mp3": Shot("883754", 13.4, 1.2, 250, 0.1),
    "sfx/coins.mp3": Shot("223341", 0.33, 0.94, 200),
    "sfx/register.mp3": Shot("184438", 0.25, 1.2, 200),
    "sfx/whoosh.mp3": Shot("607252", 0.0, 0.32, 200),
}

BEDS = {
    "sfx/ambience-day.mp3": Bed((Layer("666730", 27.0),), 24),
    "sfx/ambience-evening.mp3": Bed((Layer("854365", 62.0),), 24),
    "sfx/ambience-night.mp3": Bed((Layer("407162", 58.0),), 24),
    "sfx/ambience-market.mp3": Bed((Layer("447777", 0.6), Layer("578150", 1.0, gain=-11, low=1500)), 20),
    "sfx/ambience-storm.mp3": Bed((Layer("712091", 17.0, low=60), Layer("171981", 4.0, 40.0, -6, 300)), 22),
    "sfx/ambience-match.mp3": Bed((Layer("381673", 12.0), Layer("716986", 18.0, 52.0, -9, 300)), 24),
    "sfx/ambience-blackout.mp3": Bed((Layer("674668", 61.0, low=1500), Layer("674668", 61.0, gain=-1, low=60, high=700)), 24),
    "sfx/rain-light.mp3": Bed((Layer("856405", 42.0, low=250),), 16),
    "sfx/rain-heavy.mp3": Bed((Layer("883752", 8.0, 60.0, low=120), Layer("171981", 8.0, 50.0, -5, 800)), 16),
    "sfx/wind-ride.mp3": Bed((Layer("637183", 34.0, low=260, high=9000),), 8, 1.5),
    "sfx/wind-howl.mp3": Bed((Layer("528328", 6.0, 40.0, low=120, high=6000, even=0),), 18, 3.0),
    "sfx/spray.mp3": Bed((Layer("399822", 14.8, low=500),), 5, 1.2),
    "sfx/wade.mp3": Bed((Layer("321594", 11.0, low=150),), 5, 1.2),
    "sfx/skid.mp3": Bed((Layer("71739", 4.0, low=500, high=9000, even=40),), 6, 1.0, False),
}

REVS = {
    "sfx/engine-idle.mp3": Rev("510227", 82.0, 9.0, 30, True),
    "sfx/engine-low.mp3": Rev("510227", 101.75, 2.1, 28, True, "sfx/engine-idle.mp3"),
    "sfx/engine-mid.mp3": Rev("510227", 97.4, 3.3, 72, False, "sfx/engine-low.mp3"),
    "sfx/engine-high.mp3": Rev("510227", 57.6, 3.7, 110, False, "sfx/engine-mid.mp3"),
    "sfx/engine-pull-low.mp3": Rev("361407", 25.3, 2.0, 36, True, "sfx/engine-mid.mp3"),
    "sfx/engine-pull-high.mp3": Rev("361407", 21.2, 1.75, 40, True, "sfx/engine-high.mp3"),
    "sfx/scooter-honda.mp3": Rev("574325", 1.2, 3.0, 76, low=70),
    "sfx/scooter-vespa.mp3": Rev("448130", 5.6, 2.2, 50, True, low=70),
    "sfx/scooter-kinetic.mp3": Rev("277266", 20.0, 4.0, 110, low=70),
}

DRUMS = ("sfx/lion-drums.mp3", "792545", 58.0, 34.0, 12.574, 48, 2.5)

TRANH = "vcsl/Dan_Tranh_Normal_{}_mf_1.wav"
MARIMBA = "vcsl/Marimba_Marimba_hit_Outrigger_{}_med_01.wav"
NOTE = 1.1
SCALE = [("Fs3", 66), ("Gs3", 68), ("B3", 71), ("Cs4", 73), ("Ds4", 75), ("Fs4", 78), ("Gs4", 80), ("B4", 83), ("B4", 85), ("B4", 87)]
BARS = {"F3": 65, "C4": 72, "G4": 79, "B4": 83, "F5": 89}

MUSIC = {
    "music/menu.mp3": "choose-your-kart",
    "music/morning.mp3": "poupi-on-a-scooter",
    "music/noon.mp3": "visiting-the-city-with-your-kart",
    "music/monsoon.mp3": "cliff-road-chill",
    "music/night.mp3": "road-2-chill",
    "music/festival.mp3": "cat-race-challenge",
    "music/sunset.mp3": "road-1-chill",
    "music/flowers.mp3": "time-for-the-walk-of-the-day",
    "music/storm.mp3": "cliff-road-fight",
    "music/match.mp3": "rock-n-roll-circuit",
    "music/blackout.mp3": "quiet-saturday",
}

MUSIC_RMS = {"music/sunset.mp3": -14.5}

VOICES = {
    "voice/voice-female.mp3": "800349",
    "voice/voice-male.mp3": "817526",
}


def source(raw: Path, sid: str) -> Path:
    return raw / (sid if "." in sid else f"{sid}.mp3")


def decode(path: Path, start: float, dur: float | None, channels: int, filters: str = "anull") -> np.ndarray:
    """Decode a slice of a file through ffmpeg filters to float32 samples shaped (frames, channels)."""
    cmd = [FFMPEG, "-v", "error", "-ss", str(start)]
    if dur is not None:
        cmd += ["-t", str(dur)]
    cmd += ["-i", str(path), "-af", filters, "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).copy()


def encode(x: np.ndarray, dest: str, bitrate: str, rate: int = SR) -> None:
    """Encode float samples to an MP3 under public/audio."""
    out = OUT / dest
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [FFMPEG, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-",
           "-ar", str(rate), "-c:a", "libmp3lame", "-b:a", bitrate, str(out)]
    subprocess.run(cmd, input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)


def fades(x: np.ndarray, fade_in: float, fade_out: float) -> np.ndarray:
    """Apply short fades so one-shots never click and long tails die away."""
    n_in, n_out = max(1, int(fade_in * SR)), max(1, min(len(x) // 2, int(fade_out * SR)))
    x[:n_in] *= np.linspace(0, 1, n_in)[:, None]
    x[-n_out:] *= np.cos(np.linspace(0, np.pi / 2, n_out))[:, None]
    return x


def loopify(x: np.ndarray, xfade: float) -> np.ndarray:
    """Equal-power crossfade the tail into the head so the buffer loops without a seam."""
    n = int(xfade * SR)
    body = x[:-n].copy()
    t = np.linspace(0, np.pi / 2, n)[:, None]
    body[:n] = x[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return body


def pad(x: np.ndarray) -> np.ndarray:
    """Repeats a little of the loop at both ends, so that the codec's own silence stays outside of it."""
    n = int(PAD * SR)
    return np.concatenate([x[-n:], x, x[:n]])


def trim_onset(x: np.ndarray, floor: float = 0.1) -> np.ndarray:
    """Drop the lead-in so a one-shot starts with the event it stands for."""
    level = np.abs(x).max(axis=1)
    return x[max(0, int(np.argmax(level > floor * level.max())) - int(0.003 * SR)):]


def loudness(x: np.ndarray, whole: bool = False) -> float:
    """Loudest 400 ms of a sound in LUFS, or its loudness as a whole."""
    cmd = [FFMPEG, "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-",
           "-af", "adelay=400:all=1,apad=pad_dur=0.5,ebur128=framelog=info", "-f", "null", "-"]
    log = subprocess.run(cmd, input=np.ascontiguousarray(x, np.float32).tobytes(), capture_output=True, check=True).stderr.decode()
    if whole:
        return float(re.findall(r"I:\s*(-?[\d.]+) LUFS", log)[-1])
    return max(float(m) for m in re.findall(r"M:\s*(-?[\d.]+)", log))


def limit(x: np.ndarray, ceiling: float = -1.5) -> np.ndarray:
    lim = 10 ** (ceiling / 20)
    return np.tanh(x / lim) * lim


def loud_to(x: np.ndarray, lufs: float, whole: bool = False, ceiling: float = -1.5) -> np.ndarray:
    """Scale to a loudness target, soft-limiting peaks and never driving them more than 3 dB over the ceiling."""
    gain = min(10 ** ((lufs - loudness(x, whole)) / 20), 1.41 * 10 ** (ceiling / 20) / np.abs(x).max())
    return limit(x * gain, ceiling)


def rms_to(x: np.ndarray, db: float) -> np.ndarray:
    """Scale to an RMS target, then soft-limit peaks under the ceiling."""
    return limit(x * (10 ** (db / 20) / (np.sqrt(np.mean(x**2)) + 1e-9)))


def phrases(x: np.ndarray, most: int) -> np.ndarray:
    """Cut speech at its quietest points into up to `most` phrases, each padded to a PHRASE long slot."""
    hop = int(0.01 * SR)
    level = np.convolve((x[: len(x) // hop * hop] ** 2).reshape(-1, hop).mean(axis=1), np.ones(5) / 5, "same")
    voiced = np.flatnonzero(level > 0.01 * level.max())
    at, end, slots = voiced[0], voiced[-1], []
    while len(slots) < most and at + 45 <= end:
        stop = at + 45 + int(np.argmin(level[at + 45 : at + 80]))
        cut = fades(x[at * hop : stop * hop].copy(), 0.01, 0.04)
        slot = np.zeros((int(PHRASE * SR), 1))
        slot[: len(cut)] = loud_to(cut, LOUDNESS)
        slots.append(slot)
        at = stop
    return np.concatenate(slots)


def shot(raw: Path, dest: str) -> None:
    s = SHOTS[dest]
    tone = f"highpass=f={s.low}" + (f",lowpass=f={s.high}" if s.high else "")
    parts = [fades(trim_onset(decode(source(raw, s.sid), at, dur, 1 + s.wide, tone)), 0.002, 0.03) for at, dur in ((s.at, s.dur), *s.then)]
    encode(loud_to(fades(np.concatenate(parts), 0.001, s.out), LOUDNESS), dest, "128k" if s.wide else s.rate)


def layer(raw: Path, a: Layer, dur: float, wide: bool) -> np.ndarray:
    """A layer of a bed at the bed's loudness, before its own gain."""
    tone = f"highpass=f={a.low},lowpass=f={a.high}" + (f",dynaudnorm=f={a.even}:g=15:m=6:b=1" if a.even else "")
    take = partial(decode, source(raw, a.sid), dur=dur, filters=tone)
    if a.right is None or not wide:
        x = take(a.at, channels=1 + wide)
    else:
        x = np.hstack([take(a.at, channels=1), take(a.right, channels=1)])
    return x * 10 ** ((BED - loudness(x, True) + a.gain) / 20)


def bed(raw: Path, dest: str) -> None:
    b = BEDS[dest]
    x = sum(layer(raw, a, b.dur + b.fade, b.wide)[: int((b.dur + b.fade) * SR)] for a in b.layers)
    encode(pad(loud_to(loopify(x, b.fade), BED, True)), dest, b.rate)


def ring(raw: Path, dest: str) -> np.ndarray:
    """An engine loop at the loudness it has at the speed of the recording."""
    r = REVS[dest]
    x = engine.band(decode(source(raw, r.sid), r.at, r.dur, 1)[:, 0], SR, r.low, 14000)
    turn = engine.wheel(engine.cycles(x, SR), r.cycles, r.back)
    pace = float(np.median(engine.revs(x, SR)[1])) / engine.RATE
    long = np.tile(turn, 3)
    native = np.interp(np.arange(0, len(long) - 1, pace), np.arange(len(long)), long)
    return turn * 10 ** ((BED + 3 - loudness(native[:, None], True)) / 20)


def rev(raw: Path, dest: str) -> None:
    chain = [dest]
    while REVS[chain[-1]].like:
        chain.append(REVS[chain[-1]].like)
    turn = ring(raw, chain[-1])
    for name in reversed(chain[:-1]):
        turn = engine.line_up(ring(raw, name), turn, SR)
    encode(pad(limit(turn[:, None])), dest, "96k")


def drums(raw: Path, dest: str) -> None:
    """The drum loop with its beats pulled onto an even grid."""
    _, sid, at, dur, first, beats, pace = DRUMS
    x = decode(source(raw, sid), at, dur, 1, "highpass=f=45")[:, 0]
    marks = engine.beats(x, SR, first, beats + 1, 165)
    grid = engine.warp(x, marks, int(SR / pace)).reshape(-1, 1)
    encode(pad(loud_to(loopify(grid, 1 / pace), LOUDNESS - 2, True)), dest, "96k")


def pluck(raw: Path, string: str, tone: float, dur: float) -> np.ndarray:
    """One zither note with a soft marimba bar under it, both tuned to a MIDI pitch."""
    bar = min(BARS, key=lambda b: abs(BARS[b] - tone))
    out = np.zeros((int(dur * SR), 1))
    for path, gain in ((TRANH.format(string), 1.0), (MARIMBA.format(bar), 0.6)):
        x = trim_onset(decode(raw / path, 0, None, 1, "highpass=f=120"))
        x = tune(x, tone)
        x = x / np.abs(x[: int(0.4 * SR)]).max() * gain
        n = min(len(x), len(out))
        out[:n] += x[:n]
    return out


def tune(x: np.ndarray, tone: float) -> np.ndarray:
    """Resample a note from the pitch it has to a MIDI pitch."""
    seg = x[int(0.05 * SR) : int(0.65 * SR), 0]
    size = 1 << 18
    power = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), size))
    freqs = np.fft.rfftfreq(size, 1 / SR)
    want = 440 * 2 ** ((tone - 69) / 12)
    near = (freqs > want * 2 ** (-7.5 / 12)) & (freqs < want * 2 ** (2.5 / 12))
    have = freqs[near][power[near].argmax()]
    return np.interp(np.arange(0, len(x) - 1, want / have), np.arange(len(x)), x[:, 0])[:, None]


def notes(raw: Path, dest: str) -> None:
    """The scale of the interface, one note to a slot."""
    encode(np.concatenate([fades(loud_to(pluck(raw, name, tone, NOTE), LOUDNESS), 0.001, 0.35) for name, tone in SCALE]), dest, "96k")


def tap(raw: Path, dest: str) -> None:
    x = trim_onset(decode(raw / "vcsl/Woodblock_wood_click_mp.wav", 0, 0.2, 1, "highpass=f=500"))
    encode(loud_to(fades(x[: int(0.13 * SR)], 0.001, 0.06), LOUDNESS - 4), dest, "96k")


def phrase(raw: Path, dest: str, parts: list, dur: float) -> None:
    """A short melody of zither and marimba notes, runs and bells, spread a little to both sides."""
    out = np.zeros((int(dur * SR), 2))
    for kind, at, gain, side, *what in parts:
        if kind == "note":
            x = pluck(raw, *what, dur - at)
        else:
            path, start, length = what
            x = trim_onset(decode(raw / path, start, length, 1, "highpass=f=150"), 0.05)
            x = fades(x / np.abs(x).max(), 0.002, 0.4)
        i = int(at * SR)
        n = min(len(x), len(out) - i)
        out[i : i + n] += x[:n] * gain * np.array([np.cos((side + 1) * np.pi / 4), np.sin((side + 1) * np.pi / 4)])
    encode(loud_to(fades(out, 0.001, 0.7), LOUDNESS), dest, "128k")


RUN = "vcsl/Dan_Tranh_Gliss_Gliss_Up_{}_ff_1.wav"
BELLS = "vcsl/Bell_Tree_Stroke_BellTree_Stroke_1_Mid.wav"
PHRASES = {
    "sfx/clear.mp3": ([("run", 0.0, 1.8, 0, RUN.format("Med"), 0.2, 2.6), ("note", 0.8, 0.8, -0.3, "B3", 71), ("note", 0.81, 0.7, 0.3, "Fs4", 78), ("note", 0.82, 0.8, 0, "B4", 83)], 2.6),
    "sfx/record.mp3": ([("run", 0.0, 1.8, -0.3, RUN.format("Swl"), 2.3, 2.6), ("note", 1.45, 0.8, -0.4, "B3", 71), ("note", 1.46, 0.7, 0.4, "Ds4", 75), ("note", 1.47, 0.7, -0.2, "Fs4", 78), ("note", 1.48, 0.9, 0.2, "B4", 83), ("bells", 1.45, 0.3, 0, BELLS, 0.0, 2.6)], 3.6),
    "sfx/fail.mp3": ([("note", 0.0, 0.8, -0.2, "Fs3", 66), ("note", 0.3, 0.7, 0.2, "Ds3", 63), ("note", 0.6, 0.7, -0.2, "Cs3", 61), ("note", 0.98, 0.9, 0, "b2", 59)], 2.8),
}


def track(raw: Path, dest: str) -> None:
    x = decode(raw / "komiku" / f"{MUSIC[dest]}.mp3", 0, None, 2)
    encode(rms_to(fades(x, 0.002, 0.005), MUSIC_RMS.get(dest, -18)), dest, "128k")


def voice(raw: Path, dest: str) -> None:
    encode(phrases(decode(source(raw, VOICES[dest]), 0, None, 1, "highpass=f=120"), 10), dest, "64k", 22050)


JOBS = {
    **{dest: shot for dest in SHOTS},
    **{dest: bed for dest in BEDS},
    **{dest: rev for dest in REVS},
    DRUMS[0]: drums,
    "sfx/notes.mp3": notes,
    "sfx/tap.mp3": tap,
    **{dest: partial(phrase, parts=parts, dur=dur) for dest, (parts, dur) in PHRASES.items()},
    **{dest: track for dest in MUSIC},
    **{dest: voice for dest in VOICES},
}


def make(raw: Path, dest: str) -> str:
    JOBS[dest](raw, dest)
    return dest


def main(raw: Path, only: list[str]) -> None:
    """Build every shipped audio file, or those whose name holds one of the given words."""
    want = [dest for dest in JOBS if not only or any(word in dest for word in only)]
    with ProcessPoolExecutor() as pool:
        for dest in pool.map(partial(make, raw), want):
            print(f"{dest} {(OUT / dest).stat().st_size / 1e3:.0f} KB")
    total = sum(p.stat().st_size for p in OUT.rglob("*.mp3"))
    assert total < 21.5e6, total
    print(f"total {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
