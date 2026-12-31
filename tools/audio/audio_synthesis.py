"""Shared deterministic synthesis primitives for the M3 audio authoring tools.

The M3 catalogue generator (#163) and the cry-fallback generator (#164) use
the same pure-Python engine from the M1 first-build audio pack (#86): a stable
SHA-256 seeded LCG, a fixed noise bed, a wavetable lookup, and mono WAV
writing. Keeping them in one module makes the shared behavior reviewable and
keeps the two renderers byte-identical when only this library changes.

This is an offline authoring helper. It is never loaded by runtime code and
performs no network or audio-device I/O.
"""

from __future__ import annotations

import array
import hashlib
import math
import wave

SR = 48000
TBL_N = 2048
TBL_MASK = TBL_N - 1
TWO_PI = math.pi * 2.0
SINE_TABLE = [math.sin(TWO_PI * i / TBL_N) for i in range(TBL_N)]


def rng_from(*parts: str) -> int:
    """Stable 64-bit seed from textual parts (SHA-256, no Python hash())."""
    h = hashlib.sha256("|".join(parts).encode("utf-8")).digest()
    return int.from_bytes(h[:8], "big")


class RNG:
    """Tiny deterministic LCG, independent of Python/random implementation."""

    __slots__ = ("s",)

    def __init__(self, seed: int):
        self.s = (seed & 0xFFFFFFFF) or 0x1234567

    def u32(self) -> int:
        self.s = (1664525 * self.s + 1013904223) & 0xFFFFFFFF
        return self.s

    def random(self) -> float:
        # top 24 bits -> [0,1)
        return (self.u32() >> 8) / 16777216.0

    def uniform(self, a: float, b: float) -> float:
        return a + (b - a) * self.random()

    def choice(self, seq):
        return seq[int(self.random() * len(seq)) % len(seq)]


# --------------------------------------------------------------------------
# Dry noise bed (shared by drums, SFX, and cries; deterministic)
# --------------------------------------------------------------------------
NOISE_LEN = SR * 3
NOISE_BUF = []
STATE = 0x13579BDF


def _build_noise():
    global NOISE_BUF
    s = STATE
    buf = [0.0] * NOISE_LEN
    for i in range(NOISE_LEN):
        s = (1664525 * s + 1013904223) & 0xFFFFFFFF
        buf[i] = ((s >> 8) / 8388608.0) - 1.0
    NOISE_BUF = buf


_build_noise()


def wave_value(phase, wave, duty):
    if wave == "sine":
        return SINE_TABLE[int(phase * TBL_N) & TBL_MASK]
    if wave == "pulse":
        return (1.0 - duty) if phase < duty else -duty
    if wave == "saw":
        return 2.0 * phase - 1.0
    if wave == "tri":
        return 1.0 - 4.0 * abs(phase - 0.5)
    raise ValueError(wave)


def fade_out(samples, ms=3.0):
    n = min(len(samples), int(round(ms * SR / 1000.0)))
    if n <= 1:
        return
    for i in range(n):
        samples[-n + i] *= 1.0 - (i + 1) / n


def write_mono_wav(path, samples, one_shot=True, peak_target=0.90):
    if one_shot:
        fade_out(samples)
    peak = max(map(abs, samples)) if samples else 0.0
    scale = peak_target / peak if peak > 1e-12 else 1.0
    arr = array.array("h", [0]) * len(samples)
    for i, v in enumerate(samples):
        arr[i] = int(v * scale * 32767.0)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(arr.tobytes())
