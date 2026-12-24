"""Cuts seamless loops of whole engine cycles, all at one firing rate and phase, from recordings of single-cylinder engines."""

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, decimate, sosfiltfilt

RATE = 25
SLOW, FAST = 9.0, 95.0
HOP = 0.01
WINDOWS = ((SLOW, 22, 0.32), (22, 45, 0.17), (45, FAST, 0.09))


def band(x: np.ndarray, sr: float, lo: float, hi: float) -> np.ndarray:
    return sosfiltfilt(butter(2, [lo, hi], "bandpass", fs=sr, output="sos"), x)


def periodicity(x: np.ndarray, sr: float, freqs: np.ndarray, times: np.ndarray) -> np.ndarray:
    """How well each moment repeats at each frequency, by autocorrelation in windows of about four cycles."""
    score = np.zeros((len(times), len(freqs)))
    for lo, hi, length in WINDOWS:
        pick = (freqs >= lo) & (freqs < hi)
        n = int(length * sr)
        size = 1 << int(np.ceil(np.log2(3 * n)))
        window = np.hanning(n)
        bias = np.fft.irfft(np.abs(np.fft.rfft(window, size)) ** 2)[: size // 2]
        padded = np.pad(x, (n // 2, n))
        lag = sr / freqs[pick]
        for i, at in enumerate((times * sr).astype(int)):
            power = np.abs(np.fft.rfft(padded[at : at + n] * window, size)) ** 2
            same = np.fft.irfft(power)[: size // 2]
            same = same / (same[0] + 1e-12) / np.maximum(bias / bias[0], 0.05)
            once, twice = (np.interp(lag * k, np.arange(size // 2), same) for k in (1, 2))
            score[i, pick] = 0.7 * once + 0.3 * np.where(lag * 2 < n * 0.8, twice, once)
    return score


def revs(x: np.ndarray, sr: int) -> tuple[np.ndarray, np.ndarray]:
    """Times and firing frequencies along the smoothest path through the periodicity."""
    small = band(decimate(x, 9, ftype="fir"), sr / 9, 15, 900)
    times = np.arange(0, len(small) / (sr / 9), HOP)
    freqs = np.geomspace(SLOW, FAST, 480)
    score = periodicity(small, sr / 9, freqs, times)
    reach = 9
    steps = np.arange(-reach, reach + 1)
    best, back = score[0].copy(), np.zeros(score.shape, int)
    for i in range(1, len(times)):
        wide = np.pad(best, reach, constant_values=-np.inf)
        options = np.stack([wide[reach + d : reach + d + len(freqs)] - 0.02 * abs(d) for d in steps])
        choice = options.argmax(0)
        back[i] = np.clip(np.arange(len(freqs)) + steps[choice], 0, len(freqs) - 1)
        best = options.max(0) + score[i]
    path = [int(best.argmax())]
    for i in range(len(times) - 1, 0, -1):
        path.append(int(back[i, path[-1]]))
    return times, freqs[path[::-1]]


def warp(x: np.ndarray, marks: np.ndarray, per: int) -> np.ndarray:
    """Stretches by samples: what lies between two marks (in samples) resampled to `per` samples."""
    grid = np.interp(np.arange((len(marks) - 1) * per) / per, np.arange(len(marks)), marks)
    size = 1 << int(np.ceil(np.log2(len(x) + 1)))
    fine = np.fft.irfft(np.fft.rfft(x, size), size * 4) * 4
    return np.interp(grid * 4, np.arange(len(fine)), fine).reshape(-1, per)


def cycles(x: np.ndarray, sr: int) -> np.ndarray:
    """The recording cut into engine cycles of equal length, each lined up with the average cycle."""
    times, freq = revs(x, sr)
    phase = np.concatenate([[0], np.cumsum(gaussian_filter1d(freq, 4)[:-1] * HOP)])
    marks = np.interp(np.arange(int(phase[-1])), phase, times) * sr
    low = band(x, sr, 30, 700)
    per = sr // RATE
    for width in (0.2, 0.12, 0.08, 0.05, 0.05):
        rows = warp(low, marks, per)
        mean = np.fft.rfft(np.median(rows, 0))
        match = np.fft.irfft(np.fft.rfft(rows, axis=1) * np.conj(mean), per, axis=1)
        reach = int(width * per)
        near = np.concatenate([match[:, -reach:], match[:, : reach + 1]], 1)
        shift = gaussian_filter1d((near.argmax(1) - reach) / per, 1.2)
        span = np.diff(marks)
        marks[:-1] += shift * span
        marks[-1] += shift[-1] * span[-1]
    return warp(x, marks, per)


def level(rows: np.ndarray) -> np.ndarray:
    return np.sqrt((rows**2).mean(1)) + 1e-9


def wheel(rows: np.ndarray, count: int, back: bool) -> np.ndarray:
    """A ring of the `count` cycles that follow each other best: once around, or there and back again for a changing rev."""
    flat = gaussian_filter1d(level(rows), 0.6, mode="nearest")
    rows = rows / flat[:, None] * np.median(flat)
    per = rows.shape[1]
    fade = per // 4
    like = rows / level(rows)[:, None]
    pair = (like[1:] * like[:-1]).mean(1)
    fit = [
        pair[s - 1 : s + count].min() + (0 if back else (like[s - 1] * like[s + count - 1]).mean() + (like[s] * like[s + count]).mean()) / 2
        for s in range(1, len(rows) - count)
    ]
    order = np.arange(count) + 1 + int(np.argmax(fit))
    if back:
        order = np.r_[order, order[-2:0:-1]]
    line = np.pad(rows.ravel(), per)
    ramp = np.linspace(0, 1, fade)
    window = np.r_[ramp, np.ones(per - fade), ramp[::-1]]
    ring = np.zeros(len(order) * per)
    for i, k in enumerate(order):
        at = np.arange(i * per - fade // 2, (i + 1) * per + fade - fade // 2) % len(ring)
        ring[at] += line[(k + 1) * per - fade // 2 : (k + 2) * per + fade - fade // 2] * window
    return ring


def line_up(ring: np.ndarray, like: np.ndarray, sr: int) -> np.ndarray:
    """Turns a ring so that its average cycle adds up best with another ring's."""
    per = sr // RATE
    a, b = (np.fft.rfft(band(np.tile(r, 3), sr, 20, 400)[len(r) : 2 * len(r)].reshape(-1, per).mean(0)) for r in (ring, like))
    return np.roll(ring, int(np.fft.irfft(b * np.conj(a), per).argmax()))


def strikes(x: np.ndarray, sr: int) -> tuple[np.ndarray, np.ndarray]:
    """Times and strengths of drum hits."""
    hop, size = 256, 1024
    frames = np.lib.stride_tricks.sliding_window_view(x, size)[::hop] * np.hanning(size)
    loud = np.log1p(200 * np.abs(np.fft.rfft(frames)) / size)
    rise = np.maximum(0, np.diff(loud, axis=0)).sum(1)
    peak = np.flatnonzero((rise[1:-1] > rise[:-2]) & (rise[1:-1] >= rise[2:])) + 1
    peak = peak[rise[peak] > 0.18 * np.percentile(rise, 99)]
    return (peak * hop + size / 2) / sr, rise[peak]


def beats(x: np.ndarray, sr: int, first: float, count: int, tempo: float) -> np.ndarray:
    """Sample positions of a steady beat that follows the drummer from its first stroke."""
    at, power = strikes(x, sr)
    gap = 60 / tempo
    marks = [first]
    for _ in range(count):
        near = np.abs(at - marks[-1] - gap)
        hit = near < 0.18 * gap
        aim = marks[-1] + gap
        marks.append(aim + 0.5 * (np.average(at[hit], weights=power[hit]) - aim) if hit.any() else aim)
        if len(marks) > 8:
            gap = 0.9 * gap + 0.1 * (marks[-1] - marks[-9]) / 8
    return np.array(marks) * sr
