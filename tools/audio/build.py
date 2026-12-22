"""Render public/audio from the CC0 Freesound previews listed in CREDITS.md: python3 tools/audio/build.py <raw_dir>."""

import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parents[2] / "public" / "audio"

SFX = [
    ("sfx/horn.mp3", "615566", 0.0, 0.7, None, -3),
    ("sfx/engine.mp3", "140384", 4.0, 3.0, 0.4, -6),
    ("sfx/crash-metal-1.mp3", "151624", 0.0, 0.54, None, -3),
    ("sfx/crash-metal-2.mp3", "545692", 0.0, 0.58, None, -3),
    ("sfx/crash-plastic-1.mp3", "817951", 0.0, 0.47, None, -3),
    ("sfx/crash-plastic-2.mp3", "405655", 0.0, 0.3, None, -3),
    ("sfx/coins.mp3", "223341", 0.0, 1.27, None, -3),
    ("sfx/register.mp3", "184438", 0.05, 1.4, None, -3),
    ("sfx/whoosh.mp3", "423799", 0.4, 2.0, None, -3),
    ("sfx/click.mp3", "256116", 0.0, 0.05, None, -3),
    ("sfx/beep.mp3", "668985", 0.0, 0.8, None, -3),
    ("sfx/pickup.mp3", "611113", 0.0, 2.5, None, -3),
    ("sfx/fail-chime.mp3", "660863", 0.0, 1.4, None, -3),
    ("sfx/level-complete.mp3", "779817", 0.0, 1.8, None, -3),
    ("sfx/level-fail.mp3", "835112", 0.0, 2.0, None, -3),
]

AMBIENCE = [
    ("sfx/ambience-day.mp3", "451498", 20.0, 30.0, -24),
    ("sfx/ambience-night.mp3", "846247", 8.0, 30.0, -26),
    ("sfx/rain.mp3", "856405", 5.0, 25.0, -24),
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


def decode(path: Path, start: float, dur: float | None, channels: int) -> np.ndarray:
    """Decode a slice of a file to float32 samples shaped (frames, channels)."""
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start)]
    if dur is not None:
        cmd += ["-t", str(dur)]
    cmd += ["-i", str(path), "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"]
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
    n_in, n_out = max(1, int(fade_in * SR)), max(1, int(fade_out * SR))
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


def peak_to(x: np.ndarray, db: float) -> np.ndarray:
    """Scale so the sample peak sits at db dBFS."""
    return x * (10 ** (db / 20) / (np.abs(x).max() + 1e-9))


def rms_to(x: np.ndarray, db: float, ceiling: float = -1.5) -> np.ndarray:
    """Scale to an RMS target, then soft-limit peaks under the ceiling."""
    y = x * (10 ** (db / 20) / (np.sqrt(np.mean(x**2)) + 1e-9))
    lim = 10 ** (ceiling / 20)
    return np.tanh(y / lim) * lim


def trim_silence(x: np.ndarray, floor_db: float = -40, hop: float = 0.02) -> np.ndarray:
    """Drop quiet stretches so random voice grains land on voiced sound."""
    n = int(hop * SR)
    frames = [x[i:i + n] for i in range(0, len(x) - n, n)]
    level = np.array([np.sqrt(np.mean(f**2)) for f in frames])
    keep = level > 10 ** (floor_db / 20) * level.max()
    return np.concatenate([f for f, k in zip(frames, keep) if k])


def main(raw: Path) -> None:
    """Build every shipped audio file."""
    for dest, sid, start, dur, xfade, peak in SFX:
        x = decode(raw / f"{sid}.mp3", start, dur, 1)
        x = loopify(x, xfade) if xfade else fades(x, 0.003, 0.03)
        encode(peak_to(x, peak), dest, "96k")
    for dest, sid, start, dur, rms in AMBIENCE:
        x = loopify(decode(raw / f"{sid}.mp3", start, dur + 2.0, 1), 2.0)
        encode(rms_to(x, rms), dest, "64k")
    for dest, sid, start, dur in MUSIC:
        x = loopify(decode(raw / f"{sid}.mp3", start, dur + 2.5, 2), 2.5)
        encode(rms_to(x, -18), dest, "96k")
    for dest, sid in VOICES:
        x = trim_silence(decode(raw / f"{sid}.mp3", 0, None, 1))[: int(8 * SR)]
        encode(peak_to(x, -3), dest, "64k", 22050)
    total = sum(p.stat().st_size for p in OUT.rglob("*.mp3"))
    assert total < 6.5e6, total
    print(f"total {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
