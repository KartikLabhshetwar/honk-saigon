"""Render public/audio from the recordings listed in CREDITS.md, saved as <freesound id>.mp3, music/<title>.mp3 and vcsl/*.wav: python3 tools/audio/build.py <raw_dir> [name ...]."""

import json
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
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "audio"
TAKES = ROOT / "src" / "sound" / "takes.json"
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")

LOUDNESS = -16
BED = -23
SCORE = -18
PAD = 0.1
TAIL = 1.0
GAP = 0.12
LATE = 0.05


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
class Take:
    """Something that somebody says or calls: seconds `at` for `dur`, `gain` decibels louder or softer than a normal voice."""

    sid: str
    at: float
    dur: float
    gain: float = 0
    low: int = 100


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
class Piece:
    """A part of a piece of music that goes round, `at` samples from the start of the file for `length` samples. Its first `fade` seconds blend in from what follows its end."""

    sid: str
    at: int
    length: int
    fade: float = 0.05
    rate: str = "64k"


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
    "sfx/ambience-road.mp3": Bed((Layer("753835", 2.0),), 46, wide=False, rate="48k"),
    "sfx/ambience-birds.mp3": Bed((Layer("744053", 0.4, low=300),), 42, wide=False, rate="48k"),
    "sfx/ambience-bazaar.mp3": Bed((Layer("748852", 128.0),), 46, wide=False, rate="48k"),
    "sfx/ambience-crowd.mp3": Bed((Layer("398655", 254.0),), 46, wide=False, rate="48k"),
    "sfx/ambience-awning.mp3": Bed((Layer("826642", 130.0),), 46, wide=False, rate="48k"),
    "sfx/ambience-insects.mp3": Bed((Layer("757445", 18.0),), 46, wide=False, rate="48k"),
    "sfx/ambience-victory.mp3": Bed((Layer("99496", 36.0),), 46, wide=False, rate="48k"),
    "sfx/ambience-storm.mp3": Bed((Layer("712091", 17.0, low=60), Layer("171981", 4.0, 40.0, -6, 300)), 22),
    "street/market.mp3": Bed((Layer("832780", 0.6),), 17, wide=False, rate="48k"),
    "street/cafe.mp3": Bed((Layer("570164", 142.0),), 14, 1.5, False, "48k"),
    "street/radio.mp3": Bed((Layer("646915", 170.0, low=420, high=3400),), 20, 0.6, False, "32k"),
    "street/fans.mp3": Bed((Layer("99496", 142.0),), 14, 1.5, False, "48k"),
    "street/generator.mp3": Bed((Layer("745096", 1.0, even=0),), 6, 1.0, False, "48k"),
    "sfx/rain-light.mp3": Bed((Layer("856405", 42.0, low=250),), 16),
    "sfx/rain-heavy.mp3": Bed((Layer("883752", 8.0, 60.0, low=120), Layer("171981", 8.0, 50.0, -5, 800)), 16),
    "sfx/wind-ride.mp3": Bed((Layer("637183", 34.0, low=260, high=9000),), 8, 1.5),
    "sfx/wind-howl.mp3": Bed((Layer("528328", 6.0, 40.0, low=120, high=6000, even=0),), 18, 3.0),
    "sfx/spray.mp3": Bed((Layer("399822", 14.8, low=500),), 5, 1.2),
    "sfx/wade.mp3": Bed((Layer("321594", 11.0, low=150),), 5, 1.2),
    "sfx/skid.mp3": Bed((Layer("71739", 4.0, low=500, high=9000, even=40),), 6, 1.0, False),
}

MUSIC = {
    "music/something-elated.mp3": Piece("music/something-elated", 4416654, 4810909, 0.05, "96k"),
    "music/water-in-the-creek.mp3": Piece("music/water-in-the-creek", 3067223, 4352304, 0.08),
    "music/west-in-africa.mp3": Piece("music/west-in-africa", 1266994, 5474483),
    "music/solecism.mp3": Piece("music/solecism", 973607, 4044840, 0.08),
    "music/night-owl.mp3": Piece("music/night-owl", 2704118, 4594605),
    "music/nightfall.mp3": Piece("music/nightfall", 6011175, 4233203, 0.08),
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

SPEECH = {
    "voice/aunty.mp3": {
        "happy": (Take("572964", 0.09, 1.25), Take("569827", 0.02, 1.2), Take("515409", 0.02, 0.9), Take("572968", 0.1, 0.8), Take("640891", 0.1, 2.5)),
        "scared": (Take("492955", 0.0, 1.14), Take("551509", 0.13, 1.95), Take("552014", 0.05, 0.84), Take("546276", 0.0, 1.05), Take("569828", 0.1, 0.52), Take("530805", 0.15, 1.8)),
        "angry": (Take("530804", 0.24, 1.15), Take("495061", 0.08, 0.82), Take("530806", 0.17, 0.95), Take("530803", 0.08, 1.12), Take("495133", 0.04, 0.38)),
        "neutral": (Take("507802", 0.03, 1.48), Take("495064", 0.07, 0.88), Take("568765", 0.0, 0.4), Take("537527", 0.0, 0.38), Take("571553", 0.02, 0.37)),
    },
    "voice/grandma.mp3": {
        "happy": (Take("874392", 0.0, 1.75), Take("874428", 0.0, 1.0), Take("874438", 0.0, 1.55), Take("874442", 0.0, 1.25)),
        "scared": (Take("874431", 0.0, 0.85), Take("874452", 0.0, 0.62), Take("874393", 0.0, 0.5), Take("874443", 0.0, 0.92, -4)),
        "angry": (Take("874434", 0.92, 1.25), Take("874451", 0.0, 0.5, -4), Take("874429", 0.0, 1.2), Take("874444", 0.0, 1.45, -4)),
        "neutral": (Take("874439", 0.0, 1.15), Take("874430", 0.36, 1.39, -3), Take("874440", 0.0, 1.4)),
    },
    "voice/student.mp3": {
        "happy": (Take("801291", 0.0, 0.85), Take("818170", 0.0, 0.65), Take("818154", 0.0, 0.85), Take("800973", 0.0, 0.95), Take("801211", 0.0, 0.72)),
        "scared": (Take("818168", 0.0, 0.7), Take("801378", 0.0, 0.34, -4), Take("801386", 0.0, 1.65), Take("818142", 0.0, 0.7), Take("801391", 0.0, 0.65)),
        "angry": (Take("801011", 0.0, 0.65), Take("801009", 0.0, 0.7, -5), Take("800994", 0.0, 0.45), Take("801012", 0.0, 0.55)),
        "neutral": (Take("817684", 0.0, 1.05), Take("801177", 0.0, 0.42), Take("818157", 0.0, 1.35), Take("801137", 0.0, 0.85), Take("818146", 0.0, 0.42)),
    },
    "voice/business.mp3": {
        "happy": (Take("557373", 0.42, 0.98), Take("557373", 3.38, 0.82), Take("557373", 9.08, 1.07), Take("557373", 11.78, 1.17)),
        "scared": (Take("171942", 9.16, 0.54, -2), Take("171942", 1.43, 0.47, -2), Take("171943", 4.8, 0.7, -3), Take("171942", 3.83, 0.5, -2)),
        "angry": (Take("557375", 1.38, 0.97), Take("569568", 0.24, 1.3, -6), Take("557375", 4.04, 1.06), Take("557375", 7.8, 0.92)),
        "neutral": (Take("557374", 0.32, 0.5), Take("557374", 3.88, 0.42), Take("557374", 6.9, 0.46), Take("557374", 9.55, 0.5)),
    },
    "voice/tourist.mp3": {
        "happy": (Take("323702", 0.03, 1.6), Take("241487", 0.02, 0.9), Take("235166", 0.04, 0.72), Take("323702", 1.68, 1.2), Take("323707", 0.0, 0.33), Take("343991", 0.03, 0.78)),
        "scared": (Take("343878", 0.0, 0.6, -2), Take("242662", 0.02, 0.92), Take("253773", 0.0, 0.58, -2), Take("241568", 0.07, 0.76), Take("232472", 6.7, 0.5, -2)),
        "angry": (Take("351158", 0.07, 0.7), Take("242625", 0.05, 1.5, -3), Take("242690", 0.07, 1.23, -3)),
        "neutral": (Take("235073", 0.02, 1.5), Take("242638", 0.02, 0.47), Take("351162", 0.02, 1.1, -2), Take("241480", 0.0, 0.86)),
    },
    "voice/chef.mp3": {
        "happy": (Take("609796", 3.6, 0.76), Take("609792", 0.31, 0.9), Take("609796", 0.1, 0.58), Take("609796", 2.42, 0.46)),
        "scared": (Take("609784", 0.19, 0.47), Take("609797", 5.7, 0.6), Take("609784", 1.34, 0.44), Take("609789", 0.67, 0.4)),
        "angry": (Take("609795", 1.83, 0.87), Take("609795", 5.24, 0.9), Take("609791", 5.32, 0.72, -5), Take("609795", 7.58, 1.19)),
        "neutral": (Take("609794", 4.39, 0.73), Take("609795", 0.16, 1.2), Take("609791", 2.31, 0.41), Take("609794", 8.08, 1.76)),
    },
    "street/seller.mp3": {
        "calls": (
            Take("753831", 0.95, 3.35), Take("863619", 1.52, 2.6), Take("818997", 9.05, 4.3), Take("824082", 7.3, 4.8), Take("748837", 1.05, 1.62), Take("883589", 0.55, 5.35),
            Take("644163", 7.38, 2.85), Take("823283", 9.62, 1.75), Take("852466", 5.85, 1.75), Take("753087", 0.4, 1.5), Take("745085", 4.28, 1.24), Take("770434", 1.2, 5.65),
        ),
    },
    "street/caller.mp3": {"calls": (Take("685442", 0.0, 3.12), Take("867377", 0.66, 2.8), Take("685337", 0.12, 3.05), Take("685443", 0.05, 2.45))},
    "street/kids.mp3": {"calls": (Take("621060", 0.08, 2.85), Take("550865", 2.85, 1.6), Take("621059", 0.0, 2.12), Take("550865", 10.25, 1.75), Take("823496", 110.6, 2.6))},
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


def music(raw: Path, dest: str) -> None:
    """A loop of music and the first moments of its next round, so that a player can cross over to a second copy."""
    m = MUSIC[dest]
    n = int(m.fade * SR)
    x = decode(source(raw, m.sid), 0, None, 2)[m.at : m.at + m.length + n]
    head, end = x[:n], x[m.length :]
    t = np.linspace(0, 1, n)[:, None]
    alike = max(0, float(np.sum(head * end) / (np.linalg.norm(head) * np.linalg.norm(end))))
    x[:n] = (head * t + end * (1 - t)) / np.sqrt(t**2 + (1 - t) ** 2 + 2 * alike * t * (1 - t))
    x = x[: m.length]
    x *= 10 ** ((SCORE - loudness(x, True)) / 20)
    encode(np.concatenate([x, x[: int(TAIL * SR)]]), dest, m.rate, 32000)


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


def speech(raw: Path, dest: str) -> dict[str, list]:
    """All takes of a file one after another, and for every group where its takes start and how long they are, with room for a browser that plays them a little late."""
    parts, slots, at = [], {}, 0.0
    for group, takes in SPEECH[dest].items():
        slots[group] = []
        for t in takes:
            x = fades(trim_onset(decode(source(raw, t.sid), t.at, t.dur, 1, f"highpass=f={t.low}"), 0.03), 0.004, 0.06)
            slots[group].append([round(at, 3), round(len(x) / SR + LATE, 3)])
            parts += [loud_to(x, LOUDNESS + t.gain), np.zeros((int(GAP * SR), 1))]
            at += len(x) / SR + GAP
    encode(np.concatenate(parts), dest, "48k" if dest.startswith("street") else "64k")
    return slots


JOBS = {
    **{dest: shot for dest in SHOTS},
    **{dest: bed for dest in BEDS},
    **{dest: music for dest in MUSIC},
    **{dest: rev for dest in REVS},
    DRUMS[0]: drums,
    "sfx/notes.mp3": notes,
    "sfx/tap.mp3": tap,
    **{dest: partial(phrase, parts=parts, dur=dur) for dest, (parts, dur) in PHRASES.items()},
    **{dest: speech for dest in SPEECH},
}


def make(raw: Path, dest: str) -> tuple[str, dict | None]:
    return dest, JOBS[dest](raw, dest)


def main(raw: Path, only: list[str]) -> None:
    """Build every shipped audio file, or those whose name holds one of the given words."""
    want = [dest for dest in JOBS if not only or any(word in dest for word in only)]
    takes = json.loads(TAKES.read_text()) if TAKES.exists() else {}
    with ProcessPoolExecutor() as pool:
        for dest, slots in pool.map(partial(make, raw), want):
            print(f"{dest} {(OUT / dest).stat().st_size / 1e3:.0f} KB")
            if slots:
                takes[Path(dest).stem] = slots
    TAKES.write_text(json.dumps(takes, sort_keys=True) + "\n")
    total = sum(p.stat().st_size for p in OUT.rglob("*.mp3"))
    assert total < 16e6, total
    print(f"total {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
