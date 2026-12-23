"""Render public/audio from the CC0 Freesound previews listed in CREDITS.md: python3 tools/audio/build.py <raw_dir>."""

import re
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parents[2] / "public" / "audio"

LOUDNESS = -16
PHRASE = 0.9

SFX = [
    ("sfx/horn.mp3", "615566", 0.0, 0.7, None, 120),
    ("sfx/engine.mp3", "140384", 4.0, 3.0, 0.4, 220),
    ("sfx/engine-rev.mp3", "140384", 50.0, 3.0, 0.4, 160),
    ("sfx/crash-metal-1.mp3", "151624", 0.0, 0.54, None, 140),
    ("sfx/crash-metal-2.mp3", "545692", 0.0, 0.58, None, 120),
    ("sfx/crash-plastic-1.mp3", "566117", 0.0, 0.22, None, 120),
    ("sfx/crash-plastic-2.mp3", "405655", 0.0, 0.3, None, 120),
    ("sfx/coins.mp3", "223341", 0.33, 0.94, None, 200),
    ("sfx/register.mp3", "184438", 0.25, 1.2, None, 200),
    ("sfx/whoosh.mp3", "607252", 0.0, 0.32, None, 200),
    ("sfx/click.mp3", "256116", 0.0, 0.05, None, 120),
    ("sfx/note.mp3", "536549", 0.0, 0.78, None, 120),
    ("sfx/pickup.mp3", "611113", 0.0, 2.5, None, 200),
    ("sfx/level-fail.mp3", "835112", 0.0, 2.0, None, 120),
]

AMBIENCE = [
    ("sfx/ambience-day.mp3", "451498", 43.0, 30.0, -24, 160),
    ("sfx/ambience-night.mp3", "846247", 23.0, 30.0, -26, 100),
    ("sfx/rain.mp3", "856405", 42.0, 25.0, -24, 100),
]

MUSIC = [
    ("music/menu.mp3", "573972", 0.0, 36.0),
    ("music/morning.mp3", "521367", 0.0, 52.0),
    ("music/noon.mp3", "664200", 2.0, 52.0),
    ("music/monsoon.mp3", "472707", 0.0, 60.0),
    ("music/night.mp3", "840945", 0.0, 60.0),
    ("music/festival.mp3", "846021", 4.0, 50.0),
]

VOICES = [
    ("voice/voice-female.mp3", "800349"),
    ("voice/voice-male.mp3", "817526"),
]


def decode(path: Path, start: float, dur: float | None, channels: int, filters: str = "anull") -> np.ndarray:
    """Decode a slice of a file through ffmpeg filters to float32 samples shaped (frames, channels)."""
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start)]
    if dur is not None:
        cmd += ["-t", str(dur)]
    cmd += ["-i", str(path), "-af", filters, "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).copy()


def encode(x: np.ndarray, dest: str, bitrate: str, rate: int = SR) -> None:
    """Encode float samples to an MP3 under public/audio."""
    out = OUT / dest
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-",
           "-ar", str(rate), "-c:a", "libmp3lame", "-b:a", bitrate, str(out)]
    subprocess.run(cmd, input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)


def fades(x: np.ndarray, fade_in: float, fade_out: float) -> np.ndarray:
    """Apply short linear fades so one-shots never click."""
    n_in, n_out = max(1, int(fade_in * SR)), max(1, min(len(x) // 2, int(fade_out * SR)))
    x[:n_in] *= np.linspace(0, 1, n_in)[:, None]
    x[-n_out:] *= np.linspace(1, 0, n_out)[:, None]
    return x


def loopify(x: np.ndarray, xfade: float) -> np.ndarray:
    """Equal-power crossfade the tail into the head so the buffer loops without a seam."""
    n = int(xfade * SR)
    body = x[:-n].copy()
    t = np.linspace(0, np.pi / 2, n)[:, None]
    body[:n] = x[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return body


def trim_onset(x: np.ndarray, floor: float = 0.1) -> np.ndarray:
    """Drop the lead-in so a one-shot starts with the event it stands for."""
    level = np.abs(x).max(axis=1)
    return x[max(0, int(np.argmax(level > floor * level.max())) - int(0.003 * SR)):]


def loudness(x: np.ndarray) -> float:
    """Loudest 400 ms of a mono sound in LUFS."""
    cmd = ["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
           "-af", "adelay=400,apad=pad_dur=0.5,ebur128=framelog=info", "-f", "null", "-"]
    log = subprocess.run(cmd, input=x.astype(np.float32).tobytes(), capture_output=True, check=True).stderr.decode()
    return max(float(m) for m in re.findall(r"M:\s*(-?[\d.]+)", log))


def loud_to(x: np.ndarray, lufs: float, ceiling: float = -1.5) -> np.ndarray:
    """Scale to a loudness target, soft-limiting peaks and never driving them more than 3 dB over the ceiling."""
    lim = 10 ** (ceiling / 20)
    gain = min(10 ** ((lufs - loudness(x)) / 20), 1.41 * lim / np.abs(x).max())
    return np.tanh(x * gain / lim) * lim


def rms_to(x: np.ndarray, db: float, ceiling: float = -1.5) -> np.ndarray:
    """Scale to an RMS target, then soft-limit peaks under the ceiling."""
    y = x * (10 ** (db / 20) / (np.sqrt(np.mean(x**2)) + 1e-9))
    lim = 10 ** (ceiling / 20)
    return np.tanh(y / lim) * lim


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


def main(raw: Path) -> None:
    """Build every shipped audio file."""
    for dest, sid, start, dur, xfade, cut in SFX:
        x = decode(raw / f"{sid}.mp3", start, dur, 1, f"highpass=f={cut}")
        x = loopify(x, xfade) if xfade else fades(trim_onset(x), 0.002, 0.03)
        encode(loud_to(x, LOUDNESS), dest, "96k")
    for dest, sid, start, dur, rms, cut in AMBIENCE:
        x = loopify(decode(raw / f"{sid}.mp3", start, dur + 2.0, 1, f"highpass=f={cut},dynaudnorm=f=300:g=11"), 2.0)
        encode(rms_to(x, rms), dest, "64k")
    for dest, sid, start, dur in MUSIC:
        x = loopify(decode(raw / f"{sid}.mp3", start, dur + 2.5, 2), 2.5)
        encode(rms_to(x, -18), dest, "96k")
    for dest, sid in VOICES:
        encode(phrases(decode(raw / f"{sid}.mp3", 0, None, 1, "highpass=f=120"), 10), dest, "64k", 22050)
    total = sum(p.stat().st_size for p in OUT.rglob("*.mp3"))
    assert total < 6.5e6, total
    print(f"total {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
