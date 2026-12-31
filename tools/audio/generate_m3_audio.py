#!/usr/bin/env python3
"""M3 original audio catalogue generator (issue #163).

Generates the 19 remaining music loops, the single completion fanfare, and
the pinned 24-cue SFX set (exactly 24 new one-shots, 40 total).  The synthesis
library is the deterministic pure-Python/ffmpeg engine from the M1 first-build
audio pack (#86): no samples, no network, no AI audio service.  Fixed seeds and
algorithms make the rendered PCM deterministic; ffmpeg/libvorbis encodes OGG
Vorbis and ffmpeg ebur128 measures/normalizes loudness.

Usage:
    python3 generate_m3_audio.py                 # render all 44 M3 cues + mapping
    python3 generate_m3_audio.py --only music    # development subset (music,stingers,sfx)
    python3 generate_m3_audio.py --jobs 4
    python3 generate_m3_audio.py --list-cues

The M1 victory/acquisition stingers, first-build loops, and 16 SFX are NOT
re-authored here; they stay as delivered.  The cry corpus is #164 and is not
generated here either.
"""

from __future__ import annotations

import argparse
import array
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

# --------------------------------------------------------------------------
# Paths / constants
# --------------------------------------------------------------------------
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSET_FILES = ROOT / "content" / "assets" / "files"
OUT_AUDIO = ASSET_FILES / "audio"
MAPPING_PATH = HERE / "m3-audio-mapping.json"
FFMPEG = os.environ.get("FFMPEG", "/usr/bin/ffmpeg")
FFPROBE = os.environ.get("FFPROBE", "/usr/bin/ffprobe")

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
# Band-limited wavetables (cached per MIDI note / duty)
# --------------------------------------------------------------------------
_TABLES: dict = {}


def wave_table(wave: str, midi: int, duty: float = 0.5):
    key = (wave, midi, round(duty, 4) if wave == "pulse" else None)
    tab = _TABLES.get(key)
    if tab is not None:
        return tab
    freq = 440.0 * (2.0 ** ((midi - 69) / 12.0))
    if wave == "sine":
        tab = SINE_TABLE[:]
    else:
        hmax = min(32, max(1, int((SR * 0.45) / freq)))
        acc = [0.0] * TBL_N
        for h in range(1, hmax + 1):
            if wave == "pulse":
                amp = (4.0 / (math.pi * h)) * math.sin(math.pi * h * duty)
            elif wave == "saw":
                amp = 2.0 / (math.pi * h)
            elif wave == "tri":
                if h % 2 == 0:
                    continue
                amp = (8.0 / (math.pi * math.pi)) * (1.0 / (h * h))
                if h % 4 == 3:
                    amp = -amp
            else:
                raise ValueError(wave)
            if abs(amp) < 1e-7:
                continue
            w = TWO_PI * h / TBL_N
            for i in range(TBL_N):
                acc[i] += amp * math.sin(w * i)
        peak = max(abs(v) for v in acc) or 1.0
        tab = [v / peak for v in acc]
    _TABLES[key] = tab
    return tab


# --------------------------------------------------------------------------
# Dry noise bed (shared by drums and SFX; deterministic)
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


# --------------------------------------------------------------------------
# Instruments (shared palette for music, stingers, SFX-ish color)
# Instruments: oscs = (wave, duty, semitones, layer_gain, cents)
# --------------------------------------------------------------------------
INSTR = {}


def _inst(name, oscs, env, gain, pan=0.0, vib=None, lp=None, random_phase=False):
    INSTR[name] = {
        "oscs": oscs,
        "env": env,
        "gain": gain,
        "pan": pan,
        "vib": vib,
        "lp": lp,
        "random_phase": random_phase,
    }


def _o(wave, semi=0, lg=1.0, cents=0.0, duty=0.5):
    return (wave, duty, semi, lg, cents)


# leads / melody voices
_inst("lead_pulse", [_o("pulse", 0, 1.0, 0, 0.5), _o("pulse", 0, 0.35, 5, 0.25), _o("saw", 0, 0.30, -4)],
      (0.006, 0.09, 0.55, 0.10), 0.19, 0.0, (5.5, 7), 7000)
_inst("lead_strong", [_o("pulse", 0, 1.0, 0, 0.5), _o("pulse", 0, 0.45, 5, 0.25), _o("saw", 0, 0.40, -4), _o("saw", 12, 0.15, 0)],
      (0.005, 0.09, 0.60, 0.11), 0.18, 0.0, (5.8, 8), 7500)
_inst("lead_bright", [_o("pulse", 0, 1.0, 0, 0.25), _o("saw", 0, 0.50, 5), _o("pulse", 12, 0.25, -4, 0.5)],
      (0.004, 0.06, 0.60, 0.07), 0.18, 0.0, (6.2, 8), 8500)
_inst("lead_trainer", [_o("pulse", 0, 0.90, 0, 0.25), _o("saw", 0, 0.55, 0), _o("pulse", 12, 0.30, 3, 0.5)],
      (0.004, 0.07, 0.58, 0.08), 0.19, 0.0, (6.0, 8), 8000)
_inst("flute", [_o("tri", 0, 0.80), _o("sine", 0, 0.35, 3), _o("sine", 12, 0.15)],
      (0.035, 0.11, 0.78, 0.11), 0.15, 0.0, (5.0, 6), 5500)
_inst("pluck", [_o("pulse", 0, 0.80, 0, 0.125), _o("saw", 0, 0.25, 4), _o("tri", 12, 0.22)],
      (0.003, 0.16, 0.0, 0.035), 0.21, 0.05)
_inst("fiddle", [_o("saw", 0, 0.68, -3), _o("saw", 0, 0.50, 4), _o("tri", 0, 0.45)],
      (0.045, 0.14, 0.75, 0.12), 0.14, 0.05, (5.8, 9), 4200, True)
_inst("piano", [_o("pulse", 0, 0.55, 0, 0.25), _o("tri", 0, 0.80), _o("sine", 12, 0.30)],
      (0.003, 0.22, 0.0, 0.05), 0.16, -0.05, None, None, True)
_inst("strings", [_o("saw", 0, 0.60, -5), _o("saw", 0, 0.60, 5), _o("saw", 12, 0.25)],
      (0.16, 0.30, 0.85, 0.32), 0.052, 0.20, (4.5, 4), 3000, True)
_inst("pad_warm", [_o("saw", 0, 0.50, -7), _o("saw", 0, 0.50, 7), _o("tri", -12, 0.40)],
      (0.28, 0.50, 0.85, 0.45), 0.030, 0.0, None, 1500, True)
_inst("pad_battle", [_o("saw", 0, 0.55, -8), _o("saw", 0, 0.55, 8), _o("pulse", 0, 0.25, 0, 0.25)],
      (0.08, 0.25, 0.85, 0.20), 0.034, 0.0, None, 2200, True)
_inst("choir", [_o("sine", 0, 0.50, -6), _o("sine", 0, 0.50, 6), _o("tri", 12, 0.18), _o("saw", 0, 0.15, 0)],
      (0.22, 0.35, 0.85, 0.38), 0.050, 0.0, (4.2, 5), 3800, True)
_inst("brass", [_o("saw", 0, 0.70, 0), _o("pulse", 0, 0.40, 3, 0.5), _o("saw", -12, 0.20)],
      (0.018, 0.11, 0.75, 0.10), 0.10, 0.0, (5.0, 5), 3400)
_inst("stab", [_o("saw", 0, 0.60), _o("pulse", 0, 0.40, 0, 0.5)],
      (0.005, 0.09, 0.25, 0.06), 0.11, 0.0, None, 3200, True)
_inst("bass_tri", [_o("tri", 0, 0.85), _o("sine", 0, 0.30)],
      (0.004, 0.07, 0.82, 0.05), 0.21)
_inst("bass_pulse", [_o("pulse", 0, 0.32, 0, 0.5), _o("tri", 0, 0.90)],
      (0.003, 0.06, 0.82, 0.045), 0.20, 0.0, None, 2000)
_inst("bass_synth", [_o("saw", 0, 0.45, -4), _o("saw", 0, 0.45, 4), _o("tri", -12, 0.50)],
      (0.003, 0.07, 0.65, 0.05), 0.17, 0.0, None, 1000, True)
_inst("arp", [_o("pulse", 0, 0.90, 0, 0.125), _o("tri", 12, 0.20)],
      (0.002, 0.08, 0.0, 0.02), 0.075, -0.35)
_inst("arp2", [_o("pulse", 0, 0.90, 0, 0.25), _o("sine", 12, 0.15)],
      (0.002, 0.07, 0.0, 0.02), 0.065, 0.35)
_inst("arp_tri", [_o("tri", 0, 0.90), _o("sine", 12, 0.30)],
      (0.002, 0.12, 0.0, 0.03), 0.070, -0.20)
_inst("bell", [_o("sine", 0, 0.70), _o("sine", 12, 0.35), _o("sine", 19, 0.18)],
      (0.002, 0.55, 0.0, 0.15), 0.10, 0.25)
_inst("bell_soft", [_o("sine", 0, 0.75), _o("tri", 12, 0.25)],
      (0.003, 0.35, 0.0, 0.10), 0.075, -0.25)


# --------------------------------------------------------------------------
# Stereo render buffer + note renderer
# --------------------------------------------------------------------------
def add_note(L, R, start, dur, midi, inst, N, gain=1.0, pan=None, wrap=True):
    """Render one note (additive, short voice) into stereo float buffers.

    start/dur are seconds; notes whose release crosses N are wrapped to the
    start when wrap=True (seamless looping), or simply cut when wrap=False.
    """
    oscs = inst["oscs"]
    env = inst["env"]
    voice_gain = inst["gain"] * gain
    pan = inst["pan"] if pan is None else pan
    gl = math.sqrt(0.5 * (1.0 - pan)) * voice_gain
    gr = math.sqrt(0.5 * (1.0 + pan)) * voice_gain

    tables = []
    incs = []
    lgains = []
    for (wave, duty, semi, og, cents) in oscs:
        m = midi + semi
        tables.append(wave_table(wave, m, duty))
        f = 440.0 * (2.0 ** ((m - 69 + cents / 100.0) / 12.0))
        incs.append(f / SR)
        lgains.append(og)
    nl = len(tables)
    phases = [0.0] * nl
    if inst.get("random_phase"):
        h = (int(start * 1000.0 + 0.5) * 73856093) ^ ((midi + 128) * 19349663) ^ (int(dur * 1000.0 + 0.5) * 83492791)
        for j in range(nl):
            phases[j] = ((h >> (j * 7 + 3)) & 0xFFFF) / 65536.0

    a_n = max(0, int(round(env[0] * SR)))
    d_n = max(0, int(round(env[1] * SR)))
    sus = env[2]
    r_n = max(8, int(round(env[3] * SR)))
    gate_n = max(1, int(round(dur * SR)))

    def env_value(n):
        if a_n > 0 and n < a_n:
            return n / a_n
        if d_n > 0 and n < a_n + d_n:
            return 1.0 - (1.0 - sus) * ((n - a_n) / d_n)
        return sus

    env_gate = env_value(gate_n)

    start_i = int(round(start * SR))
    if start_i < 0:
        start_i = 0
    if start_i >= N:
        if not wrap:
            return
        start_i %= N

    vib = inst["vib"]
    lp = inst["lp"]
    lp_k = None if lp is None else (1.0 - math.exp(-TWO_PI * lp / SR))
    idx = start_i
    lfo_phase = 0.0
    lp_y = 0.0
    sine_tab = SINE_TABLE
    TN = TBL_N
    TM = TBL_MASK

    def emit(count, env0, env_step):
        nonlocal idx, lfo_phase, lp_y
        if count <= 0:
            return
        e = env0
        if vib is not None:
            rate, cents = vib
            lfo_inc = rate / SR
            depth = 2.0 ** (cents / 1200.0) - 1.0
            for _ in range(count):
                lfo = sine_tab[int(lfo_phase * TN) & TM]
                lfo_phase += lfo_inc
                if lfo_phase >= 1.0:
                    lfo_phase -= 1.0
                scale = 1.0 + depth * lfo
                v = 0.0
                for j in range(nl):
                    ph = phases[j]
                    v += tables[j][int(ph * TN) & TM] * lgains[j]
                    ph += incs[j] * scale
                    if ph >= 1.0:
                        ph -= 1.0
                    phases[j] = ph
                if lp_k is not None:
                    lp_y += lp_k * (v - lp_y)
                    v = lp_y
                y = v * e
                e += env_step
                L[idx] += y * gl
                R[idx] += y * gr
                idx += 1
                if idx >= N:
                    if wrap:
                        idx = 0
                    else:
                        break
        else:
            for _ in range(count):
                v = 0.0
                for j in range(nl):
                    ph = phases[j]
                    v += tables[j][int(ph * TN) & TM] * lgains[j]
                    ph += incs[j]
                    if ph >= 1.0:
                        ph -= 1.0
                    phases[j] = ph
                if lp_k is not None:
                    lp_y += lp_k * (v - lp_y)
                    v = lp_y
                y = v * e
                e += env_step
                L[idx] += y * gl
                R[idx] += y * gr
                idx += 1
                if idx >= N:
                    if wrap:
                        idx = 0
                    else:
                        break

    # attack
    if a_n > 0:
        atk = min(gate_n, a_n)
        if atk > 0:
            emit(atk, 0.0, 1.0 / a_n)
    # decay
    if gate_n > a_n and d_n > 0:
        dec = min(gate_n, a_n + d_n) - a_n
        if dec > 0:
            emit(dec, 1.0, -(1.0 - sus) / d_n)
    # sustain
    if gate_n > a_n + d_n:
        susn = gate_n - a_n - d_n
        if susn > 0:
            emit(susn, sus, 0.0)
    # release
    emit(r_n, env_gate, -env_gate / r_n)


class Track:
    def __init__(self, name, bpm, bars=None, seconds=None, beats_per_bar=4, wrap=True):
        self.name = name
        self.bpm = bpm
        self.spb = 60.0 / bpm
        self.beats_per_bar = beats_per_bar
        self.wrap = wrap
        self.duration = seconds if seconds is not None else bars * beats_per_bar * self.spb
        self.N = int(round(self.duration * SR))
        self.duration = self.N / SR
        self.L = [0.0] * self.N
        self.R = [0.0] * self.N

    def sec(self, beat):
        return beat * self.spb

    def add(self, inst, beat, dur, midi, gain=1.0, pan=None):
        add_note(self.L, self.R, beat * self.spb, dur * self.spb, midi,
                 INSTR[inst], self.N, gain, pan, self.wrap)

    def peak(self):
        p = 0.0
        for v in self.L:
            av = -v if v < 0 else v
            if av > p:
                p = av
        for v in self.R:
            av = -v if v < 0 else v
            if av > p:
                p = av
        return p


# --------------------------------------------------------------------------
# Drum synthesis (stereo, writes into a Track)
# --------------------------------------------------------------------------
def _pan_gains(pan, gain):
    return math.sqrt(0.5 * (1.0 - pan)) * gain, math.sqrt(0.5 * (1.0 + pan)) * gain


def _drum_add(L, R, idx, y, gl, gr, N, wrap):
    L[idx] += y * gl
    R[idx] += y * gr


def t_kick(m, beat, gain=0.5, pan=0.0, f0=155.0, f1=44.0, f_tau=0.035, tau=0.085,
           attack=0.0015, dur=0.30, click=0.05):
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    phase = 0.0
    s = NOISE_BUF
    noff = start % len(s)
    for i in range(n):
        t = i / SR
        f = f1 + (f0 - f1) * math.exp(-t / f_tau)
        phase += f / SR
        if phase >= 1.0:
            phase -= 1.0
        env = t / attack if t < attack else math.exp(-(t - attack) / tau)
        y = SINE_TABLE[int(phase * TBL_N) & TBL_MASK] * env
        if click:
            y += (s[(noff + i) % len(s)] * click) * math.exp(-t / 0.002)
        fade = (n - i) / (0.004 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


def t_snare(m, beat, gain=0.22, pan=0.0, dur=0.22, body_f=185.0, body_gain=0.35,
            tau=0.075, hp_a=0.86, attack=0.001):
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    phase = 0.0
    s = NOISE_BUF
    noff = (start + 7919) % len(s)
    yhp = 0.0
    xprev = 0.0
    for i in range(n):
        t = i / SR
        x = s[(noff + i) % len(s)]
        yhp = hp_a * (yhp + x - xprev)
        xprev = x
        env = t / attack if t < attack else math.exp(-(t - attack) / tau)
        phase += body_f / SR
        if phase >= 1.0:
            phase -= 1.0
        body = SINE_TABLE[int(phase * TBL_N) & TBL_MASK] * math.exp(-t / (tau * 0.55)) * body_gain
        y = (yhp + body) * env
        fade = (n - i) / (0.004 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


def t_hat(m, beat, gain=0.035, pan=0.25, open_=False, dur=None, tau=None, hp_a=0.55, attack=0.0008):
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    if open_:
        dur = dur or 0.42
        tau = tau or 0.11
    else:
        dur = dur or 0.08
        tau = tau or 0.018
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    s = NOISE_BUF
    noff = (start + 104729) % len(s)
    yhp = 0.0
    xprev = 0.0
    for i in range(n):
        t = i / SR
        x = s[(noff + i) % len(s)]
        yhp = hp_a * (yhp + x - xprev)
        xprev = x
        env = t / attack if t < attack else math.exp(-(t - attack) / tau)
        y = yhp * env
        fade = (n - i) / (0.004 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


def t_shaker(m, beat, gain=0.04, pan=-0.3, dur=0.13, attack=0.012, tau=0.045, hp_a=0.72):
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    s = NOISE_BUF
    noff = (start + 31337) % len(s)
    yhp = 0.0
    xprev = 0.0
    for i in range(n):
        t = i / SR
        x = s[(noff + i) % len(s)]
        yhp = hp_a * (yhp + x - xprev)
        xprev = x
        if t < attack:
            env = t / attack
        else:
            env = math.exp(-(t - attack) / tau)
        y = yhp * env
        fade = (n - i) / (0.004 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


def t_tamb(m, beat, gain=0.02, pan=0.3, dur=0.18, tau=0.055, attack=0.002):
    """Jingle-ish tambourine: high noise plus a tiny cluster of high partials."""
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    s = NOISE_BUF
    noff = (start + 65537) % len(s)
    yhp = 0.0
    xprev = 0.0
    p1 = 0.0
    p2 = 0.0
    for i in range(n):
        t = i / SR
        x = s[(noff + i) % len(s)]
        yhp = 0.68 * (yhp + x - xprev)
        xprev = x
        env = t / attack if t < attack else math.exp(-(t - attack) / tau)
        p1 += 4400.0 / SR
        p2 += 6630.0 / SR
        if p1 >= 1.0:
            p1 -= 1.0
        if p2 >= 1.0:
            p2 -= 1.0
        jingle = 0.25 * (SINE_TABLE[int(p1 * TBL_N) & TBL_MASK] + 0.6 * SINE_TABLE[int(p2 * TBL_N) & TBL_MASK]) * math.exp(-t / 0.03)
        y = (yhp + jingle * 0.4) * env
        fade = (n - i) / (0.004 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


def t_tom(m, beat, gain=0.12, pan=0.0, f0=190.0, f1=105.0, f_tau=0.05, tau=0.11,
          dur=0.28, attack=0.002):
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    phase = 0.0
    for i in range(n):
        t = i / SR
        f = f1 + (f0 - f1) * math.exp(-t / f_tau)
        phase += f / SR
        if phase >= 1.0:
            phase -= 1.0
        env = t / attack if t < attack else math.exp(-(t - attack) / tau)
        y = SINE_TABLE[int(phase * TBL_N) & TBL_MASK] * env
        fade = (n - i) / (0.004 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


def t_crash(m, beat, gain=0.09, pan=0.0, dur=1.1, tau=0.28, attack=0.003, hp_a=0.62):
    start = int(round(m.sec(beat) * SR))
    if start >= m.N:
        return
    n = int(dur * SR)
    gl, gr = _pan_gains(pan, gain)
    idx = start
    s = NOISE_BUF
    noff = (start + 999983) % len(s)
    yhp = 0.0
    xprev = 0.0
    for i in range(n):
        t = i / SR
        x = s[(noff + i) % len(s)]
        yhp = hp_a * (yhp + x - xprev)
        xprev = x
        env = t / attack if t < attack else math.exp(-(t - attack) / tau)
        y = yhp * env
        fade = (n - i) / (0.02 * SR)
        if fade < 1.0:
            y *= fade
        _drum_add(m.L, m.R, idx, y, gl, gr, m.N, m.wrap)
        idx += 1
        if idx >= m.N:
            if m.wrap:
                idx = 0
            else:
                break


DRUM_STYLES = {
    "title_soft": {
        "kick": [(0, 0.28), (2, 0.20)],
        "snare": [(1, 0.07), (3, 0.085)],
        "hat": (0.020, 0.010),
        "tamb": [(1.5, 0.018), (3.5, 0.022)],
        "fill": None,
    },
    "title_full": {
        "kick": [(0, 0.50), (1.5, 0.26), (2, 0.40), (3.5, 0.20)],
        "snare": [(1, 0.19), (3, 0.22)],
        "hat": (0.034, 0.017),
        "openhat": [(3.5, 0.032)],
        "tamb": [(0.75, 0.014), (1.25, 0.014), (2.75, 0.014), (3.25, 0.014)],
        "fill": "snare",
        "crash_gain": 0.075,
    },
    "field_soft": {
        "kick": [(0, 0.24), (2.5, 0.14)],
        "snare": [(1, 0.045), (3, 0.060)],
        "shaker": (0.028, 0.016),
        "tamb": [(1.5, 0.013), (3.5, 0.016)],
        "fill": None,
    },
    "field_full": {
        "kick": [(0, 0.32), (1.5, 0.18), (2.75, 0.16)],
        "snare": [(1, 0.075), (3, 0.095)],
        "shaker": (0.040, 0.023),
        "tamb": [(0.5, 0.015), (1.5, 0.018), (2.5, 0.015), (3.5, 0.018)],
        "fill": "tom",
        "crash_gain": 0.035,
    },
    "town_soft": {
        "kick": [(0, 0.28), (1.5, 0.18), (2.5, 0.14)],
        "snare": [(1, 0.08), (3, 0.10)],
        "hat": (0.016, 0.0),
        "shaker": (0.020, 0.011),
        "fill": None,
    },
    "town_full": {
        "kick": [(0, 0.36), (1.5, 0.20), (2, 0.28), (3.5, 0.16)],
        "snare": [(1, 0.12), (3, 0.14)],
        "hat": (0.024, 0.009),
        "shaker": (0.030, 0.016),
        "tamb": [(1.5, 0.012), (3.5, 0.015)],
        "fill": "snare",
        "crash_gain": 0.032,
    },
    "wild_soft": {
        "kick": [(0, 0.42), (1, 0.28), (2, 0.38), (3, 0.26)],
        "snare": [(1, 0.18), (3, 0.20)],
        "hat": (0.026, 0.014),
        "openhat": [(1.5, 0.026), (3.5, 0.030)],
        "fill": None,
        "crash_gain": 0.06,
    },
    "wild_full": {
        "kick": [(0, 0.54), (1, 0.30), (2, 0.48), (2.75, 0.26), (3.25, 0.20)],
        "snare": [(1, 0.23), (3, 0.25)],
        "hat": (0.036, 0.019),
        "openhat": [(1.5, 0.034), (3.5, 0.038)],
        "fill": "snare",
        "crash_gain": 0.08,
    },
    "trainer_soft": {
        "kick": [(0, 0.46), (1.5, 0.26), (2, 0.36)],
        "snare": [(1, 0.16), (3, 0.18)],
        "hat": (0.020, 0.009),
        "openhat": [(3.5, 0.022)],
        "fill": None,
        "crash_gain": 0.055,
    },
    "trainer_full": {
        "kick": [(0, 0.58), (0.75, 0.28), (1.5, 0.18), (2, 0.46), (2.5, 0.28), (3.25, 0.18)],
        "snare": [(1, 0.24), (3, 0.26)],
        "hat": (0.036, 0.019),
        "openhat": [(1.5, 0.034), (3.5, 0.038)],
        "fill": "tom",
        "crash_gain": 0.08,
    },
}


def drums(m, start_bar, bars, style_name, intensity=1.0, crash_start=False, fill_every=8):
    st = DRUM_STYLES[style_name]
    for b in range(bars):
        bar_beat = (start_bar + b) * 4
        if crash_start and b == 0 and "crash_gain" in st:
            t_crash(m, bar_beat, gain=st["crash_gain"] * intensity)
        for beat, g in st.get("kick", ()):
            t_kick(m, bar_beat + beat, gain=g * intensity)
        for beat, g in st.get("snare", ()):
            t_snare(m, bar_beat + beat, gain=g * intensity)
        hats = st.get("hat")
        if hats:
            g8, g16 = hats
            for i in range(16):
                pos = i * 0.25
                if i % 2 == 0:
                    g = g8 * (1.12 if i % 4 == 0 else 1.0) * intensity
                else:
                    g = g16 * intensity
                if g > 0.0:
                    t_hat(m, bar_beat + pos, gain=g)
        shaker = st.get("shaker")
        if shaker:
            g8, g16 = shaker
            for i in range(16):
                pos = i * 0.25
                g = (g8 if i % 2 == 0 else g16) * intensity
                if g > 0.0:
                    t_shaker(m, bar_beat + pos, gain=g)
        for beat, g in st.get("tamb", ()):
            t_tamb(m, bar_beat + beat, gain=g * intensity)
        for beat, g in st.get("openhat", ()):
            t_hat(m, bar_beat + beat, gain=g * intensity, open_=True)
        kind = st.get("fill")
        if fill_every and (b + 1) % fill_every == 0 and kind:
            if kind == "snare":
                for pos, g in ((3.25, 0.08), (3.5, 0.11), (3.75, 0.15)):
                    t_snare(m, bar_beat + pos, gain=g * intensity)
            elif kind == "tom":
                for pos, g, f0, f1 in ((3.0, 0.09, 210.0, 120.0), (3.25, 0.11, 185.0, 110.0),
                                       (3.5, 0.13, 160.0, 100.0), (3.75, 0.15, 140.0, 90.0)):
                    t_tom(m, bar_beat + pos, gain=g * intensity, f0=f0, f1=f1)


# --------------------------------------------------------------------------
# Music theory helpers
# --------------------------------------------------------------------------
MAJOR = (0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 24)
DORIAN = (0, 2, 3, 5, 7, 9, 10, 12, 14, 16, 17, 19, 24)
MINOR = (0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19, 24)
MODES = {"major": MAJOR, "dorian": DORIAN, "minor": MINOR}
_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def degree_midi(degree, tonic, mode="major"):
    return tonic + MODES[mode][degree - 1]


def parse_chord(sym):
    root = sym[0].upper()
    pc = _PC[root]
    rest = sym[1:]
    if rest.startswith("#"):
        pc += 1
        rest = rest[1:]
    elif rest.startswith("b"):
        # flat accidental: Bb, Ab, etc. (a lone 'b' is always an accidental here)
        pc -= 1
        rest = rest[1:]
    quality = rest or "maj"
    return pc % 12, quality


def chord_intervals(quality):
    q = quality.lower()
    if q in ("", "maj"):
        return [0, 4, 7]
    if q == "m":
        return [0, 3, 7]
    if q in ("7", "dom7"):
        return [0, 4, 7, 10]
    if q == "m7":
        return [0, 3, 7, 10]
    if q == "maj7":
        return [0, 4, 7, 11]
    if q in ("m7b5", "dim"):
        return [0, 3, 6, 10] if q == "m7b5" else [0, 3, 6]
    raise ValueError("unknown chord quality: " + quality)


def chord_root_midi(sym, center=48):
    pc, _ = parse_chord(sym)
    below = center - ((center - pc) % 12)
    above = below + 12
    return below if (center - below) <= (above - center) else above


def chord_tones(sym, center=60, include_octave=True):
    _, q = parse_chord(sym)
    root = chord_root_midi(sym, center)
    tones = [root + i for i in chord_intervals(q)]
    if include_octave:
        tones.append(root + 12)
    return tones


def schedule_theme(track, theme, tonic, mode, start_bar, inst, gain=1.0, articulation=0.95,
                   octave=0, transpose=0, pan=None):
    """Schedule a theme: list of bars, each a list of (scale_degree, beats)."""
    for bi, bar in enumerate(theme):
        pos = 0.0
        for deg, dur in bar:
            midi = degree_midi(deg, tonic, mode) + 12 * octave + 12 * transpose
            track.add(inst, (start_bar + bi) * 4 + pos, dur * articulation, midi,
                      gain=gain, pan=pan)
            pos += dur


BASS_WHOLE = [(0, 4, 0)]
BASS_HALF = [(0, 2, 0), (2, 2, 0)]
BASS_QUARTERS = [(0, 1, 0), (1, 1, 0), (2, 1, 0), (3, 1, 0)]
BASS_FIFTHS = [(0, 1.5, 0), (1.5, 0.5, 0), (2, 1, 7), (3, 1, 0)]
BASS_WALK = [(0, 1, 0), (1, 1, 7), (2, 1, 12), (3, 1, 7)]
BASS_PULSE = [(0, 1, 0), (1, 1, 0), (2, 1, 7), (3, 1, 0)]
BASS_TOWN = [(0, 1.5, 0), (1.5, 0.5, 7), (2, 1, 12), (3, 1, 7)]
BASS_DRIVE = [(0, 0.5, 0), (0.5, 0.5, 0), (1, 0.5, 0), (1.5, 0.5, 7),
              (2, 0.5, 0), (2.5, 0.5, 0), (3, 0.5, 0), (3.5, 0.5, 7)]
BASS_DRIVE2 = [(0, 0.5, 0), (0.5, 0.5, 0), (1, 0.5, 12), (1.5, 0.5, 7),
               (2, 0.5, 0), (2.5, 0.5, 0), (3, 0.5, 12), (3.5, 0.5, 7)]
BASS_GALLOP = [(0, 0.5, 0), (0.5, 0.25, 0), (0.75, 0.25, 0), (1, 0.5, 0),
               (1.5, 0.25, 0), (1.75, 0.25, 7), (2, 0.5, 0), (2.5, 0.25, 0),
               (2.75, 0.25, 0), (3, 0.5, 0), (3.5, 0.25, 0), (3.75, 0.25, 7)]


def schedule_bass(track, prog, start_bar, bars, inst, pattern, gain=1.0, center=41,
                  octave=0, gate=0.94):
    for b in range(bars):
        root = chord_root_midi(prog[b % len(prog)], center) + 12 * octave
        for beat, dur, semi in pattern:
            track.add(inst, (start_bar + b) * 4 + beat, dur * gate, root + semi, gain=gain)


ARP16_A = [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 4, 2, 1, 2]
ARP16_B = [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 5, 3, 2, 1]
ARP16_C = [0, 2, 3, 2, 1, 2, 3, 4, 0, 2, 3, 2, 4, 3, 2, 1]
ARP16_D = [0, 3, 1, 2, 3, 4, 2, 1, 0, 3, 1, 2, 4, 3, 2, 1]
ARP8_A = [0, 1, 2, 3, 2, 1, 2, 1]
ARP8_B = [0, 2, 1, 2, 3, 2, 1, 2]


def schedule_arp(track, prog, start_bar, bars, inst, pattern, gain=1.0, center=60,
                 step=0.25, octave=0, gate=0.9, accent=0.10):
    steps = int(round(4.0 / step))
    for b in range(bars):
        tones = chord_tones(prog[b % len(prog)], center, include_octave=True)
        for i in range(steps):
            idx = pattern[i % len(pattern)] % len(tones)
            midi = tones[idx] + 12 * octave
            g = gain * (1.0 + (accent if (i % int(round(1.0 / step))) == 0 else 0.0))
            track.add(inst, (start_bar + b) * 4 + i * step, step * gate, midi, gain=g)


def schedule_pad(track, prog, start_bar, bars, inst, gain=1.0, center=58, chord_size=4,
                 octave=0, gate=3.95):
    for b in range(bars):
        tones = chord_tones(prog[b % len(prog)], center, include_octave=True)
        for midi in tones[:chord_size]:
            track.add(inst, (start_bar + b) * 4, gate, midi + 12 * octave, gain=gain)


# --------------------------------------------------------------------------
# THEMES
# The eight-bar Troth leitmotif is original: scale degrees are relative to the
# major tonic, and each bar holds four beats.  Every cue references it (title
# and field state it, town and battles arrange it).
# --------------------------------------------------------------------------
TROTH_MOTIF = [
    [(5, 0.75), (6, 0.25), (8, 1.0), (6, 1.0), (5, 1.0)],
    [(3, 0.5), (4, 0.5), (5, 1.0), (2, 2.0)],
    [(5, 0.75), (6, 0.25), (8, 1.0), (9, 1.0), (8, 1.0)],
    [(6, 0.5), (5, 0.5), (4, 1.0), (5, 2.0)],
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (5, 1.0)],
    [(4, 0.5), (6, 0.5), (5, 1.0), (3, 2.0)],
    [(2, 0.5), (3, 0.5), (4, 0.5), (5, 0.5), (6, 1.0), (8, 1.0)],
    [(5, 1.0), (8, 3.0)],
]

TITLE_B_THEME = [
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (5, 1.0)],
    [(4, 1.0), (3, 0.5), (2, 0.5), (3, 1.0), (5, 1.0)],
    [(8, 1.0), (7, 0.5), (6, 0.5), (8, 1.0), (5, 1.0)],
    [(6, 1.5), (5, 0.5), (2, 2.0)],
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (7, 1.0)],
    [(6, 0.5), (8, 0.5), (9, 1.0), (8, 1.0), (6, 1.0)],
    [(5, 1.0), (8, 1.0), (6, 1.0), (5, 1.0)],
    [(6, 1.0), (5, 1.0), (2, 2.0)],
]

FIELD_B_THEME = [
    [(4, 1.5), (5, 0.5), (6, 1.0), (5, 1.0)],
    [(3, 1.0), (2, 0.5), (3, 0.5), (5, 2.0)],
    [(6, 1.0), (8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0)],
    [(5, 1.0), (3, 1.0), (2, 2.0)],
    [(2, 0.5), (3, 0.5), (4, 1.0), (5, 0.5), (6, 0.5), (4, 1.0)],
    [(3, 1.0), (5, 1.0), (8, 1.0), (6, 1.0)],
    [(5, 1.0), (6, 0.5), (8, 0.5), (6, 1.0), (2, 1.0)],
    [(3, 0.5), (4, 0.5), (5, 1.0), (8, 2.0)],
]

TOWN_A_THEME = [
    [(5, 1.0), (6, 0.5), (8, 0.5), (7, 1.0), (5, 1.0)],
    [(6, 1.0), (8, 0.5), (9, 0.5), (8, 1.0), (6, 1.0)],
    [(4, 1.0), (5, 0.5), (6, 0.5), (8, 2.0)],
    [(6, 1.0), (5, 0.5), (3, 0.5), (2, 2.0)],
    [(5, 1.0), (6, 0.5), (8, 0.5), (9, 1.0), (8, 1.0)],
    [(7, 1.0), (8, 1.0), (6, 1.0), (5, 1.0)],
    [(6, 1.0), (5, 1.0), (4, 1.0), (2, 1.0)],
    [(2, 1.0), (3, 1.0), (5, 2.0)],
]

TOWN_B_THEME = [
    [(8, 1.0), (7, 0.5), (6, 0.5), (5, 1.0), (4, 1.0)],
    [(5, 1.0), (6, 0.5), (8, 0.5), (9, 1.0), (8, 1.0)],
    [(6, 0.5), (5, 0.5), (4, 1.0), (5, 0.5), (6, 0.5), (8, 1.0)],
    [(9, 1.0), (8, 1.0), (7, 1.0), (5, 1.0)],
    [(8, 0.5), (9, 0.5), (8, 0.5), (6, 0.5), (5, 1.0), (4, 1.0)],
    [(5, 0.5), (6, 0.5), (8, 1.0), (7, 1.0), (8, 1.0)],
    [(8, 0.5), (9, 0.5), (8, 0.5), (6, 0.5), (4, 1.0), (5, 1.0)],
    [(2, 0.5), (3, 0.5), (5, 1.0), (2, 2.0)],
]

WILD_B_THEME = [
    [(4, 1.0), (5, 0.5), (6, 0.5), (8, 1.0), (6, 1.0)],
    [(5, 1.0), (6, 0.5), (8, 0.5), (9, 1.0), (8, 1.0)],
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (5, 1.0)],
    [(6, 0.5), (5, 0.5), (4, 1.0), (5, 1.5), (2, 0.5)],
    [(8, 0.5), (9, 0.5), (8, 0.5), (6, 0.5), (5, 1.0), (6, 1.0)],
    [(5, 1.0), (6, 0.5), (8, 0.5), (9, 1.0), (8, 1.0)],
    [(2, 0.5), (3, 0.5), (4, 0.5), (5, 0.5), (6, 1.0), (8, 1.0)],
    [(3, 0.5), (4, 0.5), (5, 1.0), (2, 2.0)],
]

TRAINER_B_THEME = [
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (5, 1.0)],
    [(8, 0.5), (9, 0.5), (8, 0.5), (6, 0.5), (4, 1.0), (6, 1.0)],
    [(5, 1.0), (6, 0.5), (5, 0.5), (3, 1.0), (2, 1.0)],
    [(4, 1.0), (5, 1.0), (6, 1.0), (8, 1.0)],
    [(9, 0.5), (8, 0.5), (8, 0.5), (6, 0.5), (5, 1.0), (6, 1.0)],
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (5, 1.0)],
    [(5, 1.0), (6, 0.5), (8, 0.5), (6, 1.0), (8, 1.0)],
    [(6, 1.0), (5, 1.0), (3, 2.0)],
]

TRAINER_C_THEME = [
    [(8, 1.0), (7, 0.5), (8, 0.5), (6, 1.0), (8, 1.0)],
    [(5, 1.0), (4, 0.5), (3, 0.5), (2, 2.0)],
    [(8, 1.0), (9, 0.5), (8, 0.5), (6, 1.0), (5, 1.0)],
    [(6, 1.0), (5, 0.5), (4, 0.5), (5, 2.0)],
    [(4, 1.0), (5, 0.5), (6, 0.5), (8, 2.0)],
    [(4, 0.5), (5, 0.5), (6, 0.5), (8, 0.5), (9, 1.0), (8, 1.0)],
    [(6, 1.0), (5, 0.5), (4, 0.5), (3, 1.0), (2, 1.0)],
    [(5, 1.0), (2, 1.0), (1, 2.0)],
]


# --------------------------------------------------------------------------
# MUSIC CUES
# --------------------------------------------------------------------------


# ==========================================================================
# M3 MUSIC CATALOGUE (issue #163)
# 13 zone field loops, 3 battle loops, 2 settlement/facility loops and the
# credits loop.  Every cue is an original procedural composition assembled
# from the shared instruments/themes above; no samples and no network.
# ==========================================================================
FIELD_LOOPS = {
    "field-glimmerwood": {
        "bpm": 120, "tonic": 62, "mode": "major",
        "A": ["D", "G", "D", "A", "Bm", "G", "A", "D"],
        "B": ["G", "D", "Bm", "A", "G", "D", "A", "D"],
        "theme": FIELD_B_THEME, "lead": "pluck", "lead2": "flute",
        "arp": "arp_tri", "arp_a": ARP16_C, "arp_b": ARP16_A,
    },
    "field-mirewood": {
        "bpm": 108, "tonic": 57, "mode": "dorian",
        "A": ["Am", "D", "Am", "G", "D", "Am", "G", "Am"],
        "B": ["G", "Am", "D", "Am", "G", "D", "Am", "Am"],
        "theme": FIELD_B_THEME, "lead": "fiddle", "lead2": "pluck",
        "arp": "arp", "arp_a": ARP16_A, "arp_b": ARP16_C,
    },
    "field-harborline": {
        "bpm": 116, "tonic": 55, "mode": "major",
        "A": ["G", "C", "G", "D", "Em", "C", "D", "G"],
        "B": ["C", "G", "Em", "D", "C", "G", "D", "D"],
        "theme": TOWN_B_THEME, "lead": "flute", "lead2": "fiddle",
        "arp": "arp_tri", "arp_a": ARP16_C, "arp_b": ARP16_B,
    },
    "field-canopy": {
        "bpm": 104, "tonic": 64, "mode": "dorian",
        "A": ["Em", "A", "Em", "D", "A", "Em", "D", "Em"],
        "B": ["D", "Em", "A", "Em", "D", "A", "Em", "Em"],
        "theme": FIELD_B_THEME, "lead": "flute", "lead2": "pluck",
        "arp": "arp2", "arp_a": ARP16_B, "arp_b": ARP16_D,
    },
    "field-cinderworks": {
        "bpm": 112, "tonic": 65, "mode": "minor",
        "A": ["Fm", "Bbm", "Fm", "C", "Db", "Bbm", "C", "Fm"],
        "B": ["Db", "Fm", "Bbm", "C", "Db", "Fm", "C", "C"],
        "theme": TRAINER_C_THEME, "lead": "fiddle", "lead2": "pluck",
        "arp": "arp", "arp_a": ARP16_D, "arp_b": ARP16_B,
    },
    "field-sunscar": {
        "bpm": 106, "tonic": 62, "mode": "minor",
        "A": ["Dm", "Gm", "Dm", "A", "Bb", "Gm", "A", "Dm"],
        "B": ["Bb", "Dm", "Gm", "A", "Bb", "Dm", "A", "A"],
        "theme": TITLE_B_THEME, "lead": "flute", "lead2": "fiddle",
        "arp": "arp_tri", "arp_a": ARP16_A, "arp_b": ARP16_C,
    },
    "field-cinder-caldera": {
        "bpm": 98, "tonic": 60, "mode": "minor",
        "A": ["Cm", "Fm", "Cm", "G", "Ab", "Fm", "G", "Cm"],
        "B": ["Ab", "Cm", "Fm", "G", "Ab", "Cm", "G", "G"],
        "theme": FIELD_B_THEME, "lead": "fiddle", "lead2": "brass",
        "arp": "arp", "arp_a": ARP16_B, "arp_b": ARP16_D,
    },
    "field-frostveil": {
        "bpm": 114, "tonic": 62, "mode": "dorian",
        "A": ["Dm", "G", "Dm", "C", "G", "Dm", "C", "Dm"],
        "B": ["C", "Dm", "G", "Dm", "C", "G", "Dm", "Dm"],
        "theme": TOWN_A_THEME, "lead": "flute", "lead2": "bell",
        "arp": "arp_tri", "arp_a": ARP16_C, "arp_b": ARP16_B,
    },
    "field-wayfarer": {
        "bpm": 110, "tonic": 60, "mode": "major",
        "A": ["C", "F", "C", "G", "Am", "F", "G", "C"],
        "B": ["F", "C", "Am", "G", "F", "C", "G", "G"],
        "theme": FIELD_B_THEME, "lead": "pluck", "lead2": "flute",
        "arp": "arp2", "arp_a": ARP16_A, "arp_b": ARP16_B,
    },
    "field-tideglass": {
        "bpm": 118, "tonic": 66, "mode": "major",
        "A": ["F#", "B", "F#", "C#", "D#m", "B", "C#", "F#"],
        "B": ["B", "F#", "D#m", "C#", "B", "F#", "C#", "C#"],
        "theme": TOWN_B_THEME, "lead": "flute", "lead2": "pluck",
        "arp": "arp_tri", "arp_a": ARP16_C, "arp_b": ARP16_A,
    },
    "field-spireward": {
        "bpm": 102, "tonic": 55, "mode": "minor",
        "A": ["Gm", "Cm", "Gm", "D", "Eb", "Cm", "D", "Gm"],
        "B": ["Eb", "Gm", "Cm", "D", "Eb", "Gm", "D", "D"],
        "theme": FIELD_B_THEME, "lead": "fiddle", "lead2": "flute",
        "arp": "arp", "arp_a": ARP16_B, "arp_b": ARP16_D,
    },
    "field-skyreach": {
        "bpm": 120, "tonic": 59, "mode": "major",
        "A": ["B", "E", "B", "F#", "G#m", "E", "F#", "B"],
        "B": ["E", "B", "G#m", "F#", "E", "B", "F#", "F#"],
        "theme": TITLE_B_THEME, "lead": "flute", "lead2": "bell",
        "arp": "arp2", "arp_a": ARP16_D, "arp_b": ARP16_A,
    },
    "field-deepreach": {
        "bpm": 96, "tonic": 57, "mode": "minor",
        "A": ["Am", "Dm", "Am", "E", "F", "Dm", "E", "Am"],
        "B": ["F", "Am", "Dm", "E", "F", "Am", "E", "E"],
        "theme": FIELD_B_THEME, "lead": "fiddle", "lead2": "flute",
        "arp": "arp_tri", "arp_a": ARP16_B, "arp_b": ARP16_C,
    },
}

BATTLE_LOOPS = {
    "battle-league": {
        "bpm": 150, "bars": 48, "tonic": 62, "mode": "major",
        "A": ["D", "G", "Bm", "A", "D", "G", "A", "A"],
        "B": ["Bm", "G", "D", "A", "Bm", "G", "A", "A"],
        "C": ["G", "A", "Bm", "A", "G", "A", "D", "D"],
        "theme_b": TITLE_B_THEME, "theme_c": TRAINER_C_THEME,
        "lead": "lead_strong", "lead2": "brass", "bass": "bass_synth",
        "arp": "arp", "arp_a": ARP16_A, "arp_b": ARP16_C,
    },
    "battle-legendary": {
        "bpm": 138, "bars": 44, "tonic": 57, "mode": "dorian",
        "A": ["Am", "D", "Am", "E", "F", "D", "E", "Am"],
        "B": ["F", "D", "Am", "E", "F", "D", "E", "E"],
        "C": ["Am", "G", "F", "E", "Am", "G", "F", "E"],
        "theme_b": TRAINER_C_THEME, "theme_c": TITLE_B_THEME,
        "lead": "lead_strong", "lead2": "choir", "bass": "bass_pulse",
        "arp": "arp", "arp_a": ARP16_C, "arp_b": ARP16_D,
    },
    "battle-seam": {
        "bpm": 126, "bars": 44, "tonic": 60, "mode": "minor",
        "A": ["Cm", "Ab", "Cm", "G", "Fm", "Ab", "G", "Cm"],
        "B": ["Ab", "Cm", "Fm", "G", "Ab", "Cm", "G", "G"],
        "C": ["Cm", "Bb", "Ab", "G", "Cm", "Bb", "Ab", "G"],
        "theme_b": TRAINER_B_THEME, "theme_c": TITLE_B_THEME,
        "lead": "lead_trainer", "lead2": "choir", "bass": "bass_synth",
        "arp": "arp2", "arp_a": ARP16_B, "arp_b": ARP16_A,
    },
}

SETTLEMENT_LOOPS = {
    "harborline": {
        "bpm": 104, "tonic": 55, "mode": "major",
        "A": ["G", "Em", "C", "D", "G", "Em", "Am", "D"],
        "B": ["C", "G", "Am", "D", "C", "G", "Am", "D"],
        "C": ["G", "C", "G", "D", "Em", "C", "D", "G"],
        "theme_a": TOWN_A_THEME, "theme_b": TOWN_B_THEME,
        "lead": "piano", "lead2": "flute",
        "arp": "arp_tri", "arp_a": ARP8_A, "arp_b": ARP8_B,
    },
    "facility": {
        "bpm": 112, "tonic": 60, "mode": "major",
        "A": ["C", "F", "C", "G", "Am", "F", "G", "C"],
        "B": ["F", "C", "Am", "G", "F", "C", "G", "G"],
        "C": ["C", "F", "C", "G", "Am", "F", "G", "C"],
        "theme_a": TOWN_B_THEME, "theme_b": TOWN_A_THEME,
        "lead": "piano", "lead2": "bell",
        "arp": "arp_tri", "arp_a": ARP8_B, "arp_b": ARP8_A,
    },
}


def build_field_loop(name):
    p = FIELD_LOOPS[name]
    m = Track(name, p["bpm"], 48, wrap=True)
    tonic, mode = p["tonic"], p["mode"]
    A, B = p["A"], p["B"]
    tA, tB = TROTH_MOTIF, p["theme"]
    lead, lead2 = p["lead"], p["lead2"]
    arp, arp_a, arp_b = p["arp"], p["arp_a"], p["arp_b"]
    intro, outro = A[:4], B[4:]

    # Intro (bars 0-3)
    schedule_pad(m, intro, 0, 4, "pad_warm", gain=0.78, center=58)
    schedule_arp(m, intro, 0, 4, arp, arp_a, gain=0.74, center=62)
    schedule_theme(m, tA[:2], tonic, mode, 0, "flute", gain=0.80, articulation=0.98)
    schedule_theme(m, tA[:2], tonic, mode, 0, "bell", gain=0.22, articulation=0.95, octave=1)
    schedule_bass(m, intro, 0, 4, "bass_tri", BASS_HALF, gain=0.55)
    drums(m, 0, 4, "field_soft", fill_every=0)

    # A (bars 4-11)
    schedule_theme(m, tA, tonic, mode, 4, lead, gain=1.0, articulation=0.88)
    schedule_theme(m, tA, tonic, mode, 4, lead2, gain=0.50, articulation=0.98)
    schedule_bass(m, A, 4, 8, "bass_tri", BASS_FIFTHS, gain=0.90)
    schedule_arp(m, A, 4, 8, arp, arp_a, gain=0.82, center=62)
    schedule_pad(m, A, 4, 8, "pad_warm", gain=0.95, center=58)
    schedule_pad(m, A, 4, 8, "strings", gain=0.52, center=64, chord_size=3)
    drums(m, 4, 8, "field_full", crash_start=True, fill_every=8)

    # B (bars 12-19)
    schedule_theme(m, tB, tonic, mode, 12, lead2, gain=1.0, articulation=0.98)
    schedule_theme(m, tB, tonic, mode, 12, lead, gain=0.55, articulation=0.86)
    schedule_bass(m, B, 12, 8, "bass_tri", BASS_TOWN, gain=0.92)
    schedule_arp(m, B, 12, 8, arp, arp_a, gain=0.80, center=62)
    schedule_pad(m, B, 12, 8, "pad_warm", gain=0.92, center=58)
    schedule_pad(m, B, 12, 8, "strings", gain=0.50, center=64, chord_size=3)
    drums(m, 12, 8, "field_full", fill_every=8)

    # A' (bars 20-27)
    schedule_theme(m, tA, tonic, mode, 20, lead, gain=1.0, articulation=0.88)
    schedule_theme(m, tA, tonic, mode, 20, lead2, gain=0.52, articulation=0.98)
    schedule_theme(m, tA, tonic, mode, 20, "bell", gain=0.18, articulation=0.90, octave=1)
    schedule_bass(m, A, 20, 8, "bass_tri", BASS_FIFTHS, gain=0.95)
    schedule_arp(m, A, 20, 8, arp, arp_b, gain=0.80, center=62)
    schedule_pad(m, A, 20, 8, "pad_warm", gain=1.0, center=58)
    schedule_pad(m, A, 20, 8, "strings", gain=0.62, center=64, chord_size=4)
    drums(m, 20, 8, "field_full", crash_start=True, fill_every=8)

    # B' (bars 28-35)
    schedule_theme(m, tB, tonic, mode, 28, lead2, gain=1.0, articulation=0.98)
    schedule_theme(m, tB, tonic, mode, 28, lead, gain=0.60, articulation=0.86)
    schedule_theme(m, tB, tonic, mode, 28, "fiddle", gain=0.30, articulation=0.97)
    schedule_bass(m, B, 28, 8, "bass_tri", BASS_TOWN, gain=0.95)
    schedule_arp(m, B, 28, 8, arp, arp_b, gain=0.82, center=62)
    schedule_arp(m, B, 28, 8, "arp2", ARP16_D, gain=0.32, center=62)
    schedule_pad(m, B, 28, 8, "pad_warm", gain=0.95, center=58)
    schedule_pad(m, B, 28, 8, "strings", gain=0.55, center=64, chord_size=4)
    drums(m, 28, 8, "field_full", crash_start=True, fill_every=8)

    # A'' (bars 36-43)
    schedule_theme(m, tA, tonic, mode, 36, lead, gain=1.0, articulation=0.88)
    schedule_theme(m, tA, tonic, mode, 36, lead2, gain=0.58, articulation=0.98)
    schedule_theme(m, tA, tonic, mode, 36, "strings", gain=0.30, articulation=0.98)
    schedule_bass(m, A, 36, 8, "bass_tri", BASS_FIFTHS, gain=1.0)
    schedule_arp(m, A, 36, 8, arp, arp_a, gain=0.84, center=62)
    schedule_arp(m, A, 36, 8, "arp2", ARP16_A, gain=0.36, center=62)
    schedule_pad(m, A, 36, 8, "pad_warm", gain=1.0, center=58)
    schedule_pad(m, A, 36, 8, "strings", gain=0.68, center=64, chord_size=4)
    drums(m, 36, 8, "field_full", crash_start=True, fill_every=8)

    # Outro (bars 44-47): soft turnaround back to the intro
    schedule_theme(m, tA[4:], tonic, mode, 44, "flute", gain=0.80, articulation=0.98)
    schedule_theme(m, tA[4:], tonic, mode, 44, "bell", gain=0.24, articulation=0.92, octave=1)
    schedule_bass(m, outro, 44, 4, "bass_tri", BASS_HALF, gain=0.60)
    schedule_arp(m, outro, 44, 4, arp, arp_b, gain=0.72, center=62)
    schedule_pad(m, outro, 44, 4, "pad_warm", gain=0.86, center=58)
    schedule_pad(m, outro, 44, 4, "strings", gain=0.40, center=64, chord_size=3)
    drums(m, 44, 4, "field_soft", intensity=0.90, fill_every=0)
    return m


def build_battle_loop(name):
    p = BATTLE_LOOPS[name]
    m = Track(name, p["bpm"], p["bars"], wrap=True)
    tonic, mode = p["tonic"], p["mode"]
    A, B, C = p["A"], p["B"], p["C"]
    lead, lead2 = p["lead"], p["lead2"]
    arp, arp_a, arp_b = p["arp"], p["arp_a"], p["arp_b"]
    bass, pad = p["bass"], "pad_battle"

    # Intro (bars 0-3)
    schedule_theme(m, [TROTH_MOTIF[0]] * 4, tonic, mode, 0, lead, gain=0.92, articulation=0.92)
    schedule_theme(m, [TROTH_MOTIF[0]] * 4, tonic, mode, 0, lead2, gain=0.30, articulation=0.90)
    schedule_bass(m, A[:4], 0, 4, bass, BASS_DRIVE, gain=0.88)
    schedule_arp(m, A[:4], 0, 4, arp, arp_a, gain=0.75, center=62)
    schedule_pad(m, A[:4], 0, 4, pad, gain=0.70, center=57)
    drums(m, 0, 4, "trainer_full", intensity=0.95, crash_start=True, fill_every=4)

    # A (bars 4-11)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 4, lead, gain=1.0, articulation=0.92)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 4, lead2, gain=0.34, articulation=0.90)
    schedule_bass(m, A, 4, 8, bass, BASS_DRIVE2, gain=1.0)
    schedule_arp(m, A, 4, 8, arp, arp_a, gain=0.85, center=62)
    schedule_pad(m, A, 4, 8, pad, gain=0.72, center=57)
    drums(m, 4, 8, "trainer_full", crash_start=True, fill_every=8)

    # B (bars 12-19)
    schedule_theme(m, p["theme_b"], tonic, mode, 12, lead, gain=0.95, articulation=0.92)
    schedule_theme(m, p["theme_b"], tonic, mode, 12, "strings", gain=0.32, articulation=0.98)
    schedule_bass(m, B, 12, 8, bass, BASS_DRIVE, gain=1.0)
    schedule_arp(m, B, 12, 8, arp, arp_b, gain=0.80, center=62)
    schedule_pad(m, B, 12, 8, pad, gain=0.72, center=57)
    drums(m, 12, 8, "trainer_full", crash_start=True, fill_every=8)

    # A' (bars 20-27)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 20, lead, gain=1.0, articulation=0.92)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 20, lead2, gain=0.40, articulation=0.90)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 20, "strings", gain=0.24, articulation=0.98)
    schedule_bass(m, A, 20, 8, bass, BASS_DRIVE2, gain=1.0)
    schedule_arp(m, A, 20, 8, arp, arp_a, gain=0.85, center=62)
    schedule_arp(m, A, 20, 8, "arp2", ARP16_D, gain=0.36, center=62, octave=1)
    schedule_pad(m, A, 20, 8, pad, gain=0.80, center=57)
    drums(m, 20, 8, "trainer_full", crash_start=True, fill_every=8)

    # C (bars 28-35): half-time bridge that builds
    schedule_theme(m, p["theme_c"], tonic, mode, 28, lead2, gain=0.95, articulation=0.94)
    schedule_theme(m, p["theme_c"], tonic, mode, 28, lead, gain=0.40, articulation=0.92)
    schedule_bass(m, C, 28, 4, bass, BASS_HALF, gain=0.82)
    schedule_bass(m, C[4:], 32, 4, bass, BASS_DRIVE2, gain=1.0)
    schedule_arp(m, C, 28, 8, arp, arp_b, gain=0.62, center=62)
    schedule_pad(m, C, 28, 8, pad, gain=0.78, center=57)
    schedule_pad(m, C, 28, 8, "strings", gain=0.45, center=62, chord_size=4)
    drums(m, 28, 4, "trainer_soft", intensity=0.92, fill_every=0)
    drums(m, 32, 4, "trainer_full", intensity=0.92, fill_every=4)
    t_crash(m, 32 * 4, gain=0.065)

    # A'' (bars 36-43)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 36, lead, gain=1.0, articulation=0.92)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 36, lead2, gain=0.45, articulation=0.90)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 36, "strings", gain=0.26, articulation=0.98)
    schedule_bass(m, A, 36, 8, bass, BASS_DRIVE2, gain=1.0)
    schedule_arp(m, A, 36, 8, arp, arp_a, gain=0.85, center=62)
    schedule_arp(m, A, 36, 8, "arp2", ARP16_A, gain=0.42, center=62)
    schedule_pad(m, A, 36, 8, pad, gain=0.82, center=57)
    schedule_pad(m, A, 36, 8, "strings", gain=0.50, center=62, chord_size=4)
    drums(m, 36, 8, "trainer_full", crash_start=True, fill_every=8)

    # Outro (bars 44-47) only for the 48-bar League cue
    if p["bars"] == 48:
        schedule_theme(m, TROTH_MOTIF[4:], tonic, mode, 44, lead, gain=0.90, articulation=0.92)
        schedule_theme(m, TROTH_MOTIF[4:], tonic, mode, 44, lead2, gain=0.36, articulation=0.90)
        schedule_bass(m, A[:4], 44, 4, bass, BASS_HALF, gain=0.75)
        schedule_arp(m, A[:4], 44, 4, arp, arp_a, gain=0.65, center=62)
        schedule_pad(m, A[:4], 44, 4, pad, gain=0.80, center=57)
        drums(m, 44, 4, "trainer_soft", intensity=0.95, fill_every=0)
    return m


def build_settlement_loop(name):
    p = SETTLEMENT_LOOPS[name]
    m = Track(name, p["bpm"], 36, wrap=True)
    tonic, mode = p["tonic"], p["mode"]
    A, B, C = p["A"], p["B"], p["C"]
    tA, tB = p["theme_a"], p["theme_b"]
    lead, lead2 = p["lead"], p["lead2"]
    arp, arp_a, arp_b = p["arp"], p["arp_a"], p["arp_b"]

    # Intro (bars 0-3)
    schedule_pad(m, A[:4], 0, 4, "pad_warm", gain=0.75, center=56)
    schedule_arp(m, A[:4], 0, 4, arp, arp_a, gain=0.70, center=58, step=0.5)
    schedule_bass(m, A[:4], 0, 4, "bass_tri", BASS_HALF, gain=0.50)
    drums(m, 0, 4, "town_soft", fill_every=0)

    # A (bars 4-11)
    schedule_theme(m, tA, tonic, mode, 4, lead, gain=1.0, articulation=0.83)
    schedule_theme(m, tA, tonic, mode, 4, lead2, gain=0.35, articulation=0.97)
    schedule_bass(m, A, 4, 8, "bass_tri", BASS_TOWN, gain=0.90)
    schedule_arp(m, A, 4, 8, arp, arp_a, gain=0.66, center=58, step=0.5)
    schedule_pad(m, A, 4, 8, "pad_warm", gain=0.90, center=56)
    schedule_pad(m, A, 4, 8, "strings", gain=0.40, center=62, chord_size=3)
    drums(m, 4, 8, "town_full", crash_start=True, fill_every=8)

    # B (bars 12-19)
    schedule_theme(m, tB, tonic, mode, 12, lead, gain=1.0, articulation=0.97)
    schedule_theme(m, tB, tonic, mode, 12, lead2, gain=0.55, articulation=0.82)
    schedule_bass(m, B, 12, 8, "bass_tri", BASS_WALK, gain=0.90)
    schedule_arp(m, B, 12, 8, arp, arp_b, gain=0.66, center=58, step=0.5)
    schedule_pad(m, B, 12, 8, "pad_warm", gain=0.90, center=56)
    schedule_pad(m, B, 12, 8, "strings", gain=0.50, center=62, chord_size=3)
    drums(m, 12, 8, "town_full", fill_every=8)

    # A' (bars 20-27)
    schedule_theme(m, tA, tonic, mode, 20, lead, gain=1.0, articulation=0.83)
    schedule_theme(m, tA, tonic, mode, 20, lead2, gain=0.60, articulation=0.97)
    schedule_theme(m, tA, tonic, mode, 20, "bell", gain=0.20, articulation=0.90, octave=1)
    schedule_bass(m, A, 20, 8, "bass_tri", BASS_TOWN, gain=0.95)
    schedule_arp(m, A, 20, 8, arp, arp_a, gain=0.70, center=58, step=0.5)
    schedule_pad(m, A, 20, 8, "pad_warm", gain=0.90, center=56)
    schedule_pad(m, A, 20, 8, "strings", gain=0.55, center=62, chord_size=3)
    drums(m, 20, 8, "town_full", crash_start=True, fill_every=8)

    # C (bars 28-35): the Troth leitmotif, warm strings and lead
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 28, lead2, gain=1.0, articulation=0.98)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 28, "strings", gain=0.45, articulation=0.98)
    schedule_theme(m, TROTH_MOTIF, tonic, mode, 28, lead, gain=0.48, articulation=0.83)
    schedule_bass(m, C, 28, 8, "bass_tri", BASS_FIFTHS, gain=0.95)
    schedule_arp(m, C, 28, 8, arp, arp_b, gain=0.66, center=58, step=0.5)
    schedule_pad(m, C, 28, 8, "pad_warm", gain=1.0, center=56)
    schedule_pad(m, C, 28, 8, "strings", gain=0.60, center=62, chord_size=4)
    drums(m, 28, 8, "town_full", crash_start=True, fill_every=8)
    return m


def build_credits():
    # 48 bars at 108 BPM = 106.7 s, a long-form sweep of the world theme.
    m = Track("credits", 108, 48, wrap=True)
    tonic = 62
    A = ["D", "G", "D", "A", "Bm", "G", "A", "D"]
    B = ["Bm", "G", "D", "A", "Bm", "G", "A", "A"]
    C = ["G", "A", "Bm", "A", "G", "A", "D", "D"]
    intro = ["D", "G", "Bm", "A"]

    schedule_pad(m, intro, 0, 4, "pad_warm", gain=0.80, center=58)
    schedule_arp(m, intro, 0, 4, "arp", ARP16_A, gain=0.70, center=62)
    schedule_theme(m, TROTH_MOTIF[:2], tonic, "major", 0, "bell", gain=0.70, articulation=0.98)
    schedule_theme(m, TROTH_MOTIF[:2], tonic, "major", 0, "flute", gain=0.34, articulation=0.98)
    schedule_bass(m, intro, 0, 4, "bass_tri", BASS_HALF, gain=0.55)
    drums(m, 0, 4, "title_soft", intensity=0.85, fill_every=0)

    schedule_theme(m, TROTH_MOTIF, tonic, "major", 4, "lead_pulse", gain=1.0, articulation=0.93)
    schedule_theme(m, TROTH_MOTIF, tonic, "major", 4, "brass", gain=0.34, articulation=0.92)
    schedule_theme(m, TROTH_MOTIF, tonic, "major", 4, "strings", gain=0.30, articulation=0.98)
    schedule_bass(m, A, 4, 8, "bass_tri", BASS_FIFTHS, gain=0.95)
    schedule_arp(m, A, 4, 8, "arp", ARP16_A, gain=0.85, center=62)
    schedule_pad(m, A, 4, 8, "pad_warm", gain=0.90, center=58)
    schedule_pad(m, A, 4, 8, "strings", gain=0.55, center=64, chord_size=3)
    drums(m, 4, 8, "title_full", crash_start=True, fill_every=8)

    schedule_theme(m, TITLE_B_THEME, tonic, "major", 12, "flute", gain=0.95, articulation=0.98)
    schedule_theme(m, TITLE_B_THEME, tonic, "major", 12, "strings", gain=0.42, articulation=0.98)
    schedule_bass(m, B, 12, 8, "bass_tri", BASS_WALK, gain=0.95)
    schedule_arp(m, B, 12, 8, "arp2", ARP16_B, gain=0.85, center=62)
    schedule_pad(m, B, 12, 8, "pad_warm", gain=0.90, center=58)
    schedule_pad(m, B, 12, 8, "strings", gain=0.45, center=64, chord_size=3)
    drums(m, 12, 8, "title_full", crash_start=True, fill_every=8)

    schedule_theme(m, TROTH_MOTIF, tonic, "major", 20, "lead_pulse", gain=1.0, articulation=0.93)
    schedule_theme(m, TROTH_MOTIF, tonic, "major", 20, "brass", gain=0.40, articulation=0.92)
    schedule_theme(m, TROTH_MOTIF, tonic, "major", 20, "bell", gain=0.24, articulation=0.90, octave=1)
    schedule_bass(m, A, 20, 8, "bass_tri", BASS_FIFTHS, gain=1.0)
    schedule_arp(m, A, 20, 8, "arp", ARP16_C, gain=0.90, center=62)
    schedule_pad(m, A, 20, 8, "pad_warm", gain=0.90, center=58)
    schedule_pad(m, A, 20, 8, "strings", gain=0.70, center=64, chord_size=4)
    drums(m, 20, 8, "title_full", crash_start=True, fill_every=8)

    schedule_theme(m, TITLE_B_THEME, tonic, "major", 28, "strings", gain=1.0, articulation=0.98)
    schedule_theme(m, TITLE_B_THEME, tonic, "major", 28, "flute", gain=0.55, articulation=0.98)
    schedule_theme(m, TITLE_B_THEME, tonic, "major", 28, "choir", gain=0.34, articulation=0.98)
    schedule_bass(m, C, 28, 8, "bass_tri", BASS_TOWN, gain=0.95)
    schedule_arp(m, C, 28, 8, "arp_tri", ARP16_B, gain=0.78, center=62)
    schedule_pad(m, C, 28, 8, "pad_warm", gain=0.95, center=58)
    schedule_pad(m, C, 28, 8, "strings", gain=0.55, center=64, chord_size=4)
    drums(m, 28, 8, "title_full", crash_start=True, fill_every=8)

    schedule_theme(m, TROTH_MOTIF, tonic, "major", 36, "lead_strong", gain=1.0, articulation=0.93)
    schedule_theme(m, TROTH_MOTIF, tonic, "major", 36, "brass", gain=0.42, articulation=0.92)
    schedule_theme(m, TROTH_MOTIF, tonic, "major", 36, "strings", gain=0.35, articulation=0.98)
    schedule_bass(m, A, 36, 8, "bass_tri", BASS_FIFTHS, gain=1.0)
    schedule_arp(m, A, 36, 8, "arp", ARP16_A, gain=0.88, center=62)
    schedule_arp(m, A, 36, 8, "arp2", ARP16_C, gain=0.40, center=62)
    schedule_pad(m, A, 36, 8, "pad_warm", gain=1.0, center=58)
    schedule_pad(m, A, 36, 8, "strings", gain=0.70, center=64, chord_size=4)
    drums(m, 36, 8, "title_full", crash_start=True, fill_every=8)

    schedule_theme(m, TROTH_MOTIF[4:], tonic, "major", 44, "flute", gain=0.90, articulation=0.98)
    schedule_theme(m, TROTH_MOTIF[4:], tonic, "major", 44, "bell", gain=0.28, articulation=0.94, octave=1)
    schedule_bass(m, B[4:], 44, 4, "bass_tri", BASS_HALF, gain=0.70)
    schedule_arp(m, B[4:], 44, 4, "arp_tri", ARP16_B, gain=0.70, center=62)
    schedule_pad(m, B[4:], 44, 4, "pad_warm", gain=0.90, center=58)
    schedule_pad(m, B[4:], 44, 4, "strings", gain=0.45, center=64, chord_size=3)
    drums(m, 44, 4, "title_soft", intensity=0.92, fill_every=0)
    return m


MUSIC_BUILDERS = {}
for _name in FIELD_LOOPS:
    MUSIC_BUILDERS[_name] = (lambda n=_name: build_field_loop(n))
for _name in BATTLE_LOOPS:
    MUSIC_BUILDERS[_name] = (lambda n=_name: build_battle_loop(n))
for _name in SETTLEMENT_LOOPS:
    MUSIC_BUILDERS[_name] = (lambda n=_name: build_settlement_loop(n))
MUSIC_BUILDERS["credits"] = build_credits


# --------------------------------------------------------------------------
# STINGER CUE (stereo one-shot; target loudness = music)
# --------------------------------------------------------------------------
def add_chord_notes(track, symbol, center, beat, dur, inst, gain=1.0, chord_size=4, octave=0):
    tones = chord_tones(symbol, center, include_octave=True)
    for midi in tones[:chord_size]:
        track.add(inst, beat, dur, midi + 12 * octave, gain=gain)


# Original completion fanfare: the Troth leitmotif's rising fifth-and-octave
# gesture resolving home to D major.  150 BPM, 10.5 beats = 4.2 s.
COMPLETION_LINE = [
    (0.00, 0.25, 5), (0.25, 0.25, 8), (0.50, 0.25, 9), (0.75, 0.25, 8),
    (1.00, 0.50, 9), (1.50, 0.50, 10), (2.00, 0.25, 9), (2.25, 0.25, 8),
    (2.50, 0.50, 6), (3.00, 0.50, 8), (3.50, 0.25, 9), (3.75, 0.25, 10),
    (4.00, 0.50, 12), (4.50, 0.50, 10), (5.00, 0.50, 9), (5.50, 0.50, 8),
    (6.00, 0.50, 6), (6.50, 0.50, 8), (7.00, 0.25, 9), (7.25, 0.25, 10),
    (7.50, 0.50, 12), (8.00, 1.50, 8),
]


def build_completion_stinger():
    m = Track("completion", 150, seconds=4.2, wrap=False)
    tonic = 62  # D4, the world's home key
    for beat, dur, deg in COMPLETION_LINE:
        midi = degree_midi(deg, tonic, "major")
        gate = 0.90 if beat < 8.0 else 0.96
        m.add("lead_strong", beat, dur * gate, midi, gain=0.95)
        m.add("brass", beat, dur * gate, midi, gain=0.38)
        m.add("bell", beat, dur * 0.92, midi + 12, gain=0.20)
    # D | G | A | Bm | G | A | D
    chord_line = [
        (0.0, 1.85, "D", "strings", 0.62),
        (2.0, 1.35, "G", "strings", 0.60),
        (3.5, 1.35, "A", "strings", 0.62),
        (5.0, 0.85, "Bm", "strings", 0.62),
        (6.0, 0.85, "G", "strings", 0.62),
        (7.0, 0.85, "A", "strings", 0.64),
        (8.0, 1.65, "D", "strings", 0.70),
    ]
    for beat, dur, sym, inst, gain in chord_line:
        add_chord_notes(m, sym, 60, beat, dur, inst, gain=gain, chord_size=4)
        add_chord_notes(m, sym, 58, beat, dur, "pad_warm", gain=gain * 1.05, chord_size=4)
        add_chord_notes(m, sym, 55, beat, dur * 0.96, "brass", gain=gain * 0.42, chord_size=3)
        if beat >= 4.0:
            add_chord_notes(m, sym, 67, beat, dur * 0.94, "bell", gain=0.12, chord_size=3)
    add_chord_notes(m, "D", 61, 8.0, 1.65, "choir", gain=0.62, chord_size=4)
    for beat, dur, sym in [(0.0, 1.0, "D"), (1.0, 1.0, "D"), (2.0, 1.0, "G"), (3.0, 0.5, "G"),
                           (3.5, 1.0, "A"), (4.5, 0.5, "A"), (5.0, 0.5, "Bm"), (5.5, 0.5, "Bm"),
                           (6.0, 0.5, "G"), (6.5, 0.5, "G"), (7.0, 0.5, "A"), (7.5, 0.5, "A"),
                           (8.0, 0.9, "D"), (8.9, 0.9, "D")]:
        m.add("bass_tri", beat, dur * 0.88, chord_root_midi(sym, 40), gain=0.95)
    # ceremonial percussion
    for beat in (0.0, 1.0, 2.0, 3.0, 3.5, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0):
        t_kick(m, beat, gain=0.34, dur=0.22)
    for beat in (1.0, 3.0, 5.5, 7.5):
        t_snare(m, beat, gain=0.18)
    for beat, g in ((4.0, 0.10), (4.25, 0.12), (4.5, 0.13), (4.75, 0.14)):
        t_snare(m, beat, gain=g)
    for beat, g, f0, f1 in ((3.25, 0.10, 210.0, 120.0), (3.5, 0.12, 190.0, 112.0),
                            (3.75, 0.14, 170.0, 104.0), (4.25, 0.10, 200.0, 118.0),
                            (4.5, 0.12, 178.0, 108.0), (4.75, 0.14, 160.0, 100.0)):
        t_tom(m, beat, gain=g, f0=f0, f1=f1)
    t_crash(m, 0.0, gain=0.075, dur=0.80, tau=0.22)
    t_crash(m, 5.0, gain=0.048, dur=0.70, tau=0.20)
    t_crash(m, 8.0, gain=0.070, dur=0.85, tau=0.24)
    for beat in (0.5, 1.5, 2.5, 3.5, 5.25, 6.25, 7.25):
        t_hat(m, beat, gain=0.022, open_=True, dur=0.20, tau=0.06)
    return m


STINGER_BUILDERS = {
    "completion": build_completion_stinger,
}


def _wave_value(phase, wave, duty):
    if wave == "sine":
        return SINE_TABLE[int(phase * TBL_N) & TBL_MASK]
    if wave == "pulse":
        return (1.0 - duty) if phase < duty else -duty
    if wave == "saw":
        return 2.0 * phase - 1.0
    if wave == "tri":
        return 1.0 - 4.0 * abs(phase - 0.5)
    raise ValueError(wave)


def add_tone(buf, start, gate, f0, f1=None, wave="sine", gain=0.3, attack=0.002,
             decay=0.08, sustain=0.0, release=0.03, duty=0.5, vib_rate=0.0,
             vib_cents=0.0, curve="lin", env="adsr"):
    """Add a gated tone.  gate is the held time, release is the tail after it."""
    if f1 is None:
        f1 = f0
    start_i = int(round(start * SR))
    gate_n = int(round(gate * SR))
    r_n = max(8, int(round(release * SR)))
    n = gate_n + r_n
    a_n = max(1, int(round(attack * SR)))
    d_n = max(1, int(round(decay * SR)))
    vdepth = 2.0 ** (vib_cents / 1200.0) - 1.0 if vib_cents else 0.0
    phase = 0.0
    env_gate = 0.0
    e = 0.0
    for i in range(n):
        t = i / SR
        if i < gate_n:
            if env == "exp":
                e = i / a_n if i < a_n else math.exp(-(i - a_n) / d_n)
            else:
                if i < a_n:
                    e = i / a_n
                elif i < a_n + d_n:
                    e = 1.0 - (1.0 - sustain) * ((i - a_n) / d_n)
                else:
                    e = sustain
            env_gate = e
        else:
            e = env_gate * (1.0 - (i - gate_n) / r_n)
        frac = min(1.0, i / max(1, gate_n))
        if curve == "exp" and f0 > 0 and f1 > 0:
            f = f0 * ((f1 / f0) ** frac)
        else:
            f = f0 + (f1 - f0) * frac
        if vdepth:
            f *= 1.0 + vdepth * math.sin(TWO_PI * vib_rate * t)
        phase += f / SR
        if phase >= 1.0:
            phase -= 1.0
        x = _wave_value(phase, wave, duty)
        j = start_i + i
        if 0 <= j < len(buf):
            buf[j] += x * e * gain
        elif j >= len(buf):
            break


def add_noise(buf, start, dur, gain=0.2, attack=0.003, tau=0.08, hp_a=0.0,
              env="exp", peak_pos=0.6, power=1.5, offset=0, fade=0.003):
    start_i = int(round(start * SR))
    n = int(round(dur * SR))
    off = (start_i + offset) % len(NOISE_BUF)
    yhp = 0.0
    xprev = 0.0
    for i in range(n):
        t = i / SR
        x = NOISE_BUF[(off + i) % len(NOISE_BUF)]
        if hp_a:
            yhp = hp_a * (yhp + x - xprev)
            xprev = x
            v = yhp
        else:
            v = x
        if env == "exp":
            e = t / attack if t < attack else math.exp(-(t - attack) / tau)
        elif env == "swell":
            u = i / max(1, n)
            if u < peak_pos:
                e = (u / peak_pos) ** power
            else:
                e = ((1.0 - u) / (1.0 - peak_pos)) ** power
        else:
            e = 1.0
        if fade > 0 and n - i < fade * SR:
            e *= (n - i) / (fade * SR)
        j = start_i + i
        if 0 <= j < len(buf):
            buf[j] += v * e * gain
        elif j >= len(buf):
            break


def add_whoosh(buf, start, dur, gain=0.3, f0=300.0, f1=5000.0, peak_pos=0.6,
               power=1.5, offset=0, hp_a=0.0):
    """Rising/falling filtered-noise whoosh (one-pole lowpass sweep)."""
    start_i = int(round(start * SR))
    n = int(round(dur * SR))
    off = (start_i + offset) % len(NOISE_BUF)
    k0 = 1.0 - math.exp(-TWO_PI * f0 / SR)
    k1 = 1.0 - math.exp(-TWO_PI * f1 / SR)
    y = 0.0
    yhp = 0.0
    xprev = 0.0
    for i in range(n):
        u = i / max(1, n)
        x = NOISE_BUF[(off + i) % len(NOISE_BUF)]
        k = k0 + (k1 - k0) * u
        y += k * (x - y)
        v = y
        if hp_a:
            yhp = hp_a * (yhp + v - xprev)
            xprev = v
            v = yhp
        if u < peak_pos:
            e = (u / peak_pos) ** power
        else:
            e = ((1.0 - u) / (1.0 - peak_pos)) ** power
        fade = 0.004 / dur
        if 1.0 - u < fade:
            e *= (1.0 - u) / fade
        j = start_i + i
        if 0 <= j < len(buf):
            buf[j] += v * e * gain
        elif j >= len(buf):
            break


def add_chime(buf, start, f, gain=0.15, decay=0.25, attack=0.002, release=0.06,
              partials=((1.0, 1.0), (2.0, 0.35), (3.0, 0.16)), offsets=None):
    """Additive sine chime with independent exponential partial decay."""
    for idx, (mult, pg) in enumerate(partials):
        off = 0 if offsets is None else offsets[idx]
        add_tone(buf, start + (off if idx else 0), decay * 0.9, f * mult, gain=gain * pg,
                 attack=attack, decay=decay / (1.0 + 0.6 * (mult - 1.0)), sustain=0.0,
                 release=release, env="exp")


# --------------------------------------------------------------------------
# SFX: 16 signature one-shots, each 0.08-1.5 s, envelope to silence
# --------------------------------------------------------------------------


# --------------------------------------------------------------------------
# SFX: 24 additional signature one-shots (M3 #163), 0.07-1.0 s, envelope to silence
# --------------------------------------------------------------------------
def sfx_menu_open():
    b = [0.0] * int(round(0.18 * SR))
    add_whoosh(b, 0.0, 0.15, gain=0.28, f0=420.0, f1=2600.0, peak_pos=0.55,
               power=1.5, offset=31001, hp_a=0.84)
    add_tone(b, 0.0, 0.045, 659.26, None, "pulse", gain=0.18, attack=0.002,
             decay=0.040, sustain=0.25, release=0.030, duty=0.25)
    add_tone(b, 0.050, 0.080, 987.77, None, "pulse", gain=0.24, attack=0.002,
             decay=0.070, sustain=0.25, release=0.040, duty=0.25)
    add_chime(b, 0.050, 1975.53, gain=0.040, decay=0.14, attack=0.002, release=0.05,
              partials=((1.0, 1.0), (2.0, 0.30)))
    return b, 0.18


def sfx_menu_close():
    b = [0.0] * int(round(0.16 * SR))
    add_tone(b, 0.0, 0.045, 783.99, None, "pulse", gain=0.20, attack=0.002,
             decay=0.040, sustain=0.25, release=0.025, duty=0.25)
    add_tone(b, 0.045, 0.065, 523.25, None, "pulse", gain=0.24, attack=0.002,
             decay=0.055, sustain=0.22, release=0.035, duty=0.25)
    add_tone(b, 0.045, 0.060, 261.63, None, "tri", gain=0.08, attack=0.003,
             decay=0.05, sustain=0.20, release=0.03)
    add_noise(b, 0.0, 0.020, gain=0.045, attack=0.001, tau=0.006, hp_a=0.60, offset=32003)
    return b, 0.16


def sfx_bag_open():
    b = [0.0] * int(round(0.26 * SR))
    add_noise(b, 0.0, 0.16, gain=0.12, attack=0.010, tau=0.070, hp_a=0.75,
              env="swell", peak_pos=0.40, power=1.2, offset=33001)
    add_whoosh(b, 0.0, 0.14, gain=0.18, f0=700.0, f1=2200.0, peak_pos=0.50,
               power=1.4, offset=33011, hp_a=0.82)
    add_chime(b, 0.100, 1318.51, gain=0.10, decay=0.18, attack=0.002, release=0.05,
              partials=((1.0, 1.0), (2.0, 0.28)))
    add_chime(b, 0.155, 1760.0, gain=0.070, decay=0.18, attack=0.002, release=0.05,
              partials=((1.0, 1.0), (2.0, 0.28)))
    return b, 0.26


def sfx_party_open():
    b = [0.0] * int(round(0.24 * SR))
    for start, f, g in ((0.0, 659.26, 0.15), (0.055, 783.99, 0.14), (0.110, 1046.50, 0.16)):
        add_chime(b, start, f, gain=g, decay=0.20, attack=0.002, release=0.06,
                  partials=((1.0, 1.0), (2.0, 0.30), (3.0, 0.12)))
        add_tone(b, start, 0.07, f * 0.5, None, "tri", gain=g * 0.35, attack=0.003,
                 decay=0.08, sustain=0.25, release=0.05)
    add_noise(b, 0.04, 0.16, gain=0.030, attack=0.02, tau=0.08, hp_a=0.92,
              env="exp", offset=34001)
    return b, 0.24


def sfx_pc_open():
    b = [0.0] * int(round(0.38 * SR))
    add_whoosh(b, 0.0, 0.28, gain=0.22, f0=500.0, f1=3200.0, peak_pos=0.45,
               power=1.4, offset=35001, hp_a=0.84)
    for start, f in ((0.020, 523.25), (0.075, 659.26), (0.130, 783.99), (0.185, 1046.50)):
        add_tone(b, start, 0.045, f, None, "pulse", gain=0.16, attack=0.002,
                 decay=0.04, sustain=0.25, release=0.03, duty=0.25)
        add_chime(b, start, f * 2.0, gain=0.030, decay=0.14, attack=0.002, release=0.05)
    add_tone(b, 0.0, 0.22, 110.0, 132.0, "sine", gain=0.075, attack=0.04,
             decay=0.10, sustain=0.65, release=0.10, curve="exp")
    return b, 0.38


def sfx_tab_move():
    b = [0.0] * int(round(0.07 * SR))
    # Sustained body keeps the crest factor low enough that the -18 LUFS
    # short-cue proxy is reachable below the -1 dBTP true-peak ceiling.
    add_tone(b, 0.0, 0.050, 1174.66, 1479.98, "pulse", gain=0.24, attack=0.001,
             decay=0.010, sustain=0.60, release=0.012, duty=0.25)
    add_tone(b, 0.0, 0.045, 587.33, 739.99, "tri", gain=0.10, attack=0.001,
             decay=0.010, sustain=0.55, release=0.012)
    add_noise(b, 0.0, 0.008, gain=0.020, attack=0.0005, tau=0.003, hp_a=0.50, offset=36003)
    return b, 0.07


def sfx_screen_transition():
    b = [0.0] * int(round(0.32 * SR))
    add_whoosh(b, 0.0, 0.28, gain=0.40, f0=300.0, f1=4500.0, peak_pos=0.55,
               power=1.6, offset=37001, hp_a=0.84)
    add_whoosh(b, 0.02, 0.24, gain=0.18, f0=1200.0, f1=7000.0, peak_pos=0.60,
               power=1.8, offset=37011, hp_a=0.88)
    add_tone(b, 0.0, 0.20, 180.0, 360.0, "tri", gain=0.06, attack=0.06,
             decay=0.08, sustain=0.50, release=0.10, curve="exp")
    return b, 0.32


def sfx_door():
    b = [0.0] * int(round(0.38 * SR))
    add_tone(b, 0.0, 0.060, 92.0, 58.0, "sine", gain=0.50, attack=0.003,
             decay=0.05, sustain=0.0, release=0.06, env="exp", curve="exp")
    add_noise(b, 0.0, 0.10, gain=0.24, attack=0.002, tau=0.035, hp_a=0.25, offset=38001)
    add_noise(b, 0.05, 0.24, gain=0.075, attack=0.05, tau=0.12, hp_a=0.70,
              env="swell", peak_pos=0.40, power=1.3, offset=38011)
    add_tone(b, 0.06, 0.18, 330.0, 260.0, "saw", gain=0.025, attack=0.05,
             decay=0.08, sustain=0.45, release=0.08, curve="exp")
    return b, 0.38


def sfx_stairs():
    b = [0.0] * int(round(0.30 * SR))
    for start, f0, f1, g in ((0.0, 170.0, 105.0, 0.34), (0.13, 210.0, 125.0, 0.30)):
        add_tone(b, start, 0.045, f0, f1, "sine", gain=g, attack=0.002,
                 decay=0.05, sustain=0.0, release=0.05, env="exp", curve="exp")
        add_noise(b, start, 0.06, gain=0.11, attack=0.001, tau=0.020, hp_a=0.30,
                  offset=int(39001 + start * 1000))
    add_tone(b, 0.0, 0.16, 110.0, 130.0, "tri", gain=0.045, attack=0.03,
             decay=0.06, sustain=0.45, release=0.07)
    return b, 0.30


def sfx_pickup():
    b = [0.0] * int(round(0.32 * SR))
    for start, f, g in ((0.0, 1318.51, 0.14), (0.06, 1567.98, 0.14), (0.12, 2093.0, 0.16)):
        add_chime(b, start, f, gain=g, decay=0.22, attack=0.002, release=0.06,
                  partials=((1.0, 1.0), (2.0, 0.30), (3.0, 0.10)))
        add_tone(b, start, 0.06, f * 0.5, None, "tri", gain=g * 0.30, attack=0.002,
                 decay=0.07, sustain=0.25, release=0.04)
    add_noise(b, 0.05, 0.20, gain=0.030, attack=0.03, tau=0.10, hp_a=0.92,
              env="exp", offset=40001)
    return b, 0.32


def sfx_field_heal():
    b = [0.0] * int(round(0.70 * SR))
    for f, g in ((523.25, 0.070), (659.26, 0.062), (783.99, 0.055)):
        add_tone(b, 0.0, 0.34, f, f * 1.06, "sine", gain=g, attack=0.16,
                 decay=0.18, sustain=0.65, release=0.22, curve="exp")
    for start, f, g in ((0.02, 783.99, 0.12), (0.16, 987.77, 0.11), (0.30, 1174.66, 0.12)):
        add_chime(b, start, f, gain=g, decay=0.28, attack=0.002, release=0.09,
                  partials=((1.0, 1.0), (2.0, 0.28), (3.0, 0.10)))
        add_tone(b, start, 0.09, f * 0.5, None, "tri", gain=g * 0.30, attack=0.003,
                 decay=0.10, sustain=0.25, release=0.06)
    add_noise(b, 0.20, 0.42, gain=0.035, attack=0.08, tau=0.18, hp_a=0.92,
              env="exp", offset=41001)
    return b, 0.70


def sfx_waypoint():
    b = [0.0] * int(round(0.60 * SR))
    add_whoosh(b, 0.0, 0.50, gain=0.30, f0=200.0, f1=1800.0, peak_pos=0.60,
               power=1.5, offset=42001, hp_a=0.82)
    add_tone(b, 0.0, 0.38, 110.0, None, "sine", gain=0.10, attack=0.10,
             decay=0.18, sustain=0.60, release=0.15)
    add_chime(b, 0.10, 523.25, gain=0.16, decay=0.40, attack=0.002, release=0.08,
              partials=((1.0, 1.0), (2.0, 0.30)))
    add_chime(b, 0.28, 783.99, gain=0.13, decay=0.34, attack=0.002, release=0.08,
              partials=((1.0, 1.0), (2.0, 0.28)))
    add_chime(b, 0.40, 1046.50, gain=0.09, decay=0.26, attack=0.002, release=0.07,
              partials=((1.0, 1.0), (2.0, 0.25)))
    return b, 0.60


def sfx_bike_dash():
    b = [0.0] * int(round(0.48 * SR))
    add_whoosh(b, 0.0, 0.36, gain=0.35, f0=250.0, f1=3000.0, peak_pos=0.35,
               power=1.8, offset=43001, hp_a=0.80)
    add_tone(b, 0.0, 0.30, 95.0, 140.0, "saw", gain=0.085, attack=0.05,
             decay=0.10, sustain=0.70, release=0.10, curve="exp")
    add_tone(b, 0.02, 0.30, 190.0, 280.0, "pulse", gain=0.040, attack=0.05,
             decay=0.10, sustain=0.65, release=0.10, duty=0.25, curve="exp")
    add_noise(b, 0.10, 0.28, gain=0.06, attack=0.06, tau=0.12, hp_a=0.72,
              env="swell", peak_pos=0.45, power=1.4, offset=43011)
    return b, 0.48


def sfx_run_away():
    b = [0.0] * int(round(0.42 * SR))
    add_whoosh(b, 0.0, 0.34, gain=0.35, f0=4200.0, f1=450.0, peak_pos=0.35,
               power=1.5, offset=44001, hp_a=0.84)
    for start, g in ((0.04, 0.10), (0.16, 0.08), (0.26, 0.06)):
        add_noise(b, start, 0.05, gain=g, attack=0.002, tau=0.018, hp_a=0.35,
                  offset=int(44011 + start * 1000))
    add_tone(b, 0.0, 0.22, 260.0, 140.0, "tri", gain=0.05, attack=0.02,
             decay=0.08, sustain=0.40, release=0.08, curve="exp")
    return b, 0.42


def sfx_stat_up():
    b = [0.0] * int(round(0.52 * SR))
    add_whoosh(b, 0.0, 0.44, gain=0.20, f0=500.0, f1=4200.0, peak_pos=0.65,
               power=1.5, offset=45001, hp_a=0.86)
    for start, f, g in ((0.0, 523.25, 0.16), (0.08, 659.26, 0.17),
                        (0.16, 783.99, 0.18), (0.26, 1046.50, 0.20)):
        add_tone(b, start, 0.085, f, None, "pulse", gain=g, attack=0.002,
                 decay=0.06, sustain=0.30, release=0.05, duty=0.25)
        add_tone(b, start, 0.075, f * 0.5, None, "tri", gain=g * 0.45, attack=0.002,
                 decay=0.06, sustain=0.25, release=0.05)
        add_chime(b, start, f * 2.0, gain=0.035, decay=0.16, attack=0.002, release=0.06)
    return b, 0.52


def sfx_stat_down():
    b = [0.0] * int(round(0.52 * SR))
    add_whoosh(b, 0.0, 0.44, gain=0.20, f0=4200.0, f1=450.0, peak_pos=0.45,
               power=1.5, offset=46001, hp_a=0.86)
    for start, f, g in ((0.0, 1046.50, 0.20), (0.08, 783.99, 0.18),
                        (0.16, 659.26, 0.17), (0.26, 523.25, 0.16)):
        add_tone(b, start, 0.085, f, None, "pulse", gain=g, attack=0.002,
                 decay=0.06, sustain=0.30, release=0.05, duty=0.25)
        add_tone(b, start, 0.075, f * 0.5, None, "tri", gain=g * 0.45, attack=0.002,
                 decay=0.06, sustain=0.25, release=0.05)
    add_tone(b, 0.20, 0.22, 220.0, 140.0, "sine", gain=0.06, attack=0.02,
             decay=0.08, sustain=0.40, release=0.08, curve="exp")
    return b, 0.52


def sfx_status_tick():
    b = [0.0] * int(round(0.26 * SR))
    for start, f, g in ((0.0, 246.94, 0.22), (0.09, 220.0, 0.20)):
        add_tone(b, start, 0.045, f, None, "pulse", gain=g, attack=0.002,
                 decay=0.035, sustain=0.30, release=0.03, duty=0.50)
        add_tone(b, start, 0.040, f * 0.5, None, "tri", gain=g * 0.50, attack=0.002,
                 decay=0.035, sustain=0.25, release=0.03)
        add_noise(b, start, 0.015, gain=0.045, attack=0.001, tau=0.005, hp_a=0.55,
                  offset=int(47001 + start * 1000))
    return b, 0.26


def sfx_low_hp():
    b = [0.0] * int(round(0.42 * SR))
    for start in (0.0, 0.16):
        add_tone(b, start, 0.075, 880.0, None, "pulse", gain=0.26, attack=0.004,
                 decay=0.05, sustain=0.45, release=0.035, duty=0.50)
        add_tone(b, start, 0.070, 440.0, None, "tri", gain=0.11, attack=0.004,
                 decay=0.05, sustain=0.40, release=0.03)
        add_noise(b, start, 0.02, gain=0.035, attack=0.002, tau=0.008, hp_a=0.60,
                  offset=int(48001 + start * 1000))
    add_tone(b, 0.0, 0.28, 110.0, None, "sine", gain=0.055, attack=0.06,
             decay=0.10, sustain=0.50, release=0.10)
    return b, 0.42


def sfx_move_miss():
    b = [0.0] * int(round(0.26 * SR))
    add_whoosh(b, 0.0, 0.22, gain=0.45, f0=900.0, f1=200.0, peak_pos=0.35,
               power=1.8, offset=49001, hp_a=0.86)
    add_tone(b, 0.0, 0.10, 440.0, 330.0, "tri", gain=0.045, attack=0.02,
             decay=0.06, sustain=0.30, release=0.07, curve="exp")
    add_noise(b, 0.04, 0.16, gain=0.05, attack=0.03, tau=0.07, hp_a=0.80,
              env="swell", peak_pos=0.40, power=1.4, offset=49011)
    return b, 0.26


def sfx_super_effective():
    b = [0.0] * int(round(0.60 * SR))
    add_noise(b, 0.0, 0.16, gain=0.36, attack=0.001, tau=0.050, hp_a=0.35, offset=50001)
    add_tone(b, 0.0, 0.10, 180.0, 70.0, "sine", gain=0.42, attack=0.002,
             decay=0.09, sustain=0.0, release=0.08, env="exp", curve="exp")
    add_whoosh(b, 0.0, 0.30, gain=0.20, f0=1200.0, f1=6000.0, peak_pos=0.40,
               power=1.6, offset=50011, hp_a=0.86)
    for start, f, g in ((0.04, 1046.50, 0.13), (0.09, 1318.51, 0.12), (0.14, 1567.98, 0.11)):
        add_chime(b, start, f, gain=g, decay=0.22, attack=0.002, release=0.07,
                  partials=((1.0, 1.0), (2.0, 0.30)))
    add_tone(b, 0.30, 0.16, 659.26, None, "pulse", gain=0.09, attack=0.003,
             decay=0.10, sustain=0.30, release=0.06, duty=0.25)
    return b, 0.60


def sfx_not_very_effective():
    b = [0.0] * int(round(0.42 * SR))
    add_tone(b, 0.0, 0.12, 140.0, 70.0, "sine", gain=0.38, attack=0.002,
             decay=0.10, sustain=0.0, release=0.08, env="exp", curve="exp")
    add_noise(b, 0.0, 0.18, gain=0.22, attack=0.002, tau=0.060, hp_a=0.15, offset=51001)
    add_tone(b, 0.02, 0.10, 220.0, 150.0, "tri", gain=0.08, attack=0.004,
             decay=0.08, sustain=0.20, release=0.06, curve="exp")
    add_noise(b, 0.10, 0.20, gain=0.035, attack=0.03, tau=0.10, hp_a=0.60,
              env="swell", peak_pos=0.40, power=1.3, offset=51011)
    return b, 0.42


def sfx_badge_get():
    b = [0.0] * int(round(0.95 * SR))
    seq = ((0.00, 659.26, 0.09, 0.13), (0.10, 783.99, 0.09, 0.14),
           (0.20, 987.77, 0.10, 0.15), (0.30, 1046.50, 0.10, 0.15),
           (0.42, 1318.51, 0.30, 0.17))
    for start, f, gate, g in seq:
        add_tone(b, start, gate, f, None, "pulse", gain=g, attack=0.002,
                 decay=0.07, sustain=0.30, release=0.05, duty=0.25)
        add_tone(b, start, gate * 0.9, f * 0.5, None, "tri", gain=g * 0.55, attack=0.002,
                 decay=0.07, sustain=0.25, release=0.05)
        add_chime(b, start, f * 2.0, gain=0.045, decay=0.24, attack=0.002, release=0.08,
                  partials=((1.0, 1.0), (2.0, 0.28)))
    for f, g in ((523.25, 0.10), (659.26, 0.09), (783.99, 0.08)):
        add_tone(b, 0.42, 0.32, f, None, "tri", gain=g, attack=0.004,
                 decay=0.24, sustain=0.35, release=0.12)
    add_chime(b, 0.55, 2093.0, gain=0.075, decay=0.26, attack=0.002, release=0.08)
    add_chime(b, 0.65, 2637.02, gain=0.055, decay=0.24, attack=0.002, release=0.07)
    add_noise(b, 0.45, 0.42, gain=0.035, attack=0.06, tau=0.18, hp_a=0.92,
              env="exp", offset=52001)
    return b, 0.95


def sfx_quest_update():
    b = [0.0] * int(round(0.58 * SR))
    for start, f, g in ((0.0, 783.99, 0.16), (0.10, 987.77, 0.17), (0.22, 1174.66, 0.19)):
        add_tone(b, start, 0.10, f, None, "pulse", gain=g, attack=0.002,
                 decay=0.07, sustain=0.30, release=0.05, duty=0.25)
        add_tone(b, start, 0.09, f * 0.5, None, "tri", gain=g * 0.45, attack=0.002,
                 decay=0.07, sustain=0.25, release=0.05)
        add_chime(b, start, f * 2.0, gain=0.045, decay=0.22, attack=0.002, release=0.08,
                  partials=((1.0, 1.0), (2.0, 0.30)))
    add_tone(b, 0.22, 0.20, 293.66, None, "tri", gain=0.075, attack=0.004,
             decay=0.14, sustain=0.35, release=0.10)
    add_noise(b, 0.20, 0.30, gain=0.030, attack=0.05, tau=0.14, hp_a=0.92,
              env="exp", offset=53001)
    return b, 0.58


def sfx_tm_learn():
    b = [0.0] * int(round(0.90 * SR))
    freqs = [440.0, 493.88, 554.37, 659.26, 739.99, 880.0, 987.77, 1108.73, 1318.51]
    for i, f in enumerate(freqs):
        start = 0.02 + i * 0.065
        add_tone(b, start, 0.045, f, f * 1.02, "pulse", gain=0.075 + 0.004 * i,
                 attack=0.0015, decay=0.04, sustain=0.0, release=0.035, duty=0.125)
        if i % 2 == 0:
            add_chime(b, start, f * 2.0, gain=0.030, decay=0.18, attack=0.0015, release=0.06,
                      partials=((1.0, 1.0), (2.0, 0.22)))
    add_chime(b, 0.62, 1760.0, gain=0.085, decay=0.28, attack=0.002, release=0.08)
    add_chime(b, 0.72, 2217.46, gain=0.065, decay=0.26, attack=0.002, release=0.08)
    add_noise(b, 0.50, 0.38, gain=0.035, attack=0.08, tau=0.16, hp_a=0.92,
              env="exp", offset=54001)
    return b, 0.90


SFX_BUILDERS = [
    ("menu-open", sfx_menu_open),
    ("menu-close", sfx_menu_close),
    ("bag-open", sfx_bag_open),
    ("party-open", sfx_party_open),
    ("pc-open", sfx_pc_open),
    ("tab-move", sfx_tab_move),
    ("screen-transition", sfx_screen_transition),
    ("door", sfx_door),
    ("stairs", sfx_stairs),
    ("pickup", sfx_pickup),
    ("field-heal", sfx_field_heal),
    ("waypoint", sfx_waypoint),
    ("bike-dash", sfx_bike_dash),
    ("run-away", sfx_run_away),
    ("stat-up", sfx_stat_up),
    ("stat-down", sfx_stat_down),
    ("status-tick", sfx_status_tick),
    ("low-hp", sfx_low_hp),
    ("move-miss", sfx_move_miss),
    ("super-effective", sfx_super_effective),
    ("not-very-effective", sfx_not_very_effective),
    ("badge-get", sfx_badge_get),
    ("quest-update", sfx_quest_update),
    ("tm-learn", sfx_tm_learn),
]


_I_RE = re.compile(r"I:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+LUFS")
_TP_RE = re.compile(r"Peak:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+dBFS")


def _fade_out(samples, ms=3.0):
    n = min(len(samples), int(round(ms * SR / 1000.0)))
    if n <= 1:
        return
    for i in range(n):
        samples[-n + i] *= 1.0 - (i + 1) / n


SFX_LEAD_IN = 0.015   # seconds of silence before every SFX one-shot
CRY_LEAD_IN = 0.005   # seconds of silence before every cry-fallback one-shot


def prepend_one_shot_lead_in(samples, lead_in=SFX_LEAD_IN):
    """Small silent lead-in: the Vorbis decoder then reconstructs a silent
    first sample instead of pre-echoing a transient into the file edge."""
    return [0.0] * int(round(lead_in * SR)) + samples


def pad_one_shot_tail(samples, fade_ms=25.0, pad_ms=20.0):
    """Fade the M3 one-shot body and append silence.

    The Vorbis encoder can drop a few milliseconds from the end of very short
    streams. Without a silent pad the still-ringing chime tail of a cue such
    as party-open would become the last decoded sample. The fade is applied to
    the composed body, then 20 ms of digital silence guarantees the decoded
    edge is quiet for every cue.
    """
    buffered = list(samples)
    _fade_out(buffered, fade_ms)
    buffered.extend([0.0] * int(round(pad_ms * SR / 1000.0)))
    return buffered


def write_stereo_wav(path, L, R, one_shot=False, peak_target=0.90):
    if one_shot:
        _fade_out(L)
        _fade_out(R)
    peak = max(max(map(abs, L)), max(map(abs, R)))
    scale = peak_target / peak if peak > 1e-12 else 1.0
    n = len(L)
    arr = array.array("h", [0]) * (2 * n)
    for i in range(n):
        arr[2 * i] = int(L[i] * scale * 32767.0)
        arr[2 * i + 1] = int(R[i] * scale * 32767.0)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(arr.tobytes())


def write_mono_wav(path, samples, one_shot=True, peak_target=0.90):
    if one_shot:
        _fade_out(samples)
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


def _run(cmd):
    r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if r.returncode != 0:
        raise RuntimeError("command failed: " + " ".join(str(c) for c in cmd) + "\n" + r.stderr[-2000:])
    return r.stderr


def measure_loudness(path, loops=1):
    """Return (integrated LUFS, true peak dBFS) via ffmpeg ebur128."""
    cmd = [FFMPEG, "-hide_banner", "-nostats"]
    if loops and loops > 1:
        cmd += ["-stream_loop", str(loops - 1)]
    cmd += ["-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"]
    err = _run(cmd)
    is_ = _I_RE.findall(err)
    tps = _TP_RE.findall(err)
    if not is_ or not tps:
        raise RuntimeError("could not parse ebur128 output for " + str(path))

    def parse(v):
        return float("-inf") if v == "-inf" else float(v)

    return parse(is_[-1]), parse(tps[-1])


def encode_ogg(src_wav, dst_ogg, gain_db, limit, quality, channels):
    af = [f"volume={gain_db:.4f}dB"]
    if limit is not None:
        af.append(
            f"alimiter=limit={limit:.4f}:attack=5:release=50:level=disabled:latency=1"
        )
    cmd = [
        FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src_wav),
        "-af", ",".join(af), "-c:a", "libvorbis", "-q:a", str(quality),
        "-ar", "48000", "-ac", str(channels), "-map_metadata", "-1",
        "-fflags", "+bitexact", "-flags:a", "+bitexact", str(dst_ogg),
    ]
    _run(cmd)


def decode_to_wav(src_audio, dst_wav):
    """Decode an encoded candidate back to PCM for the short-cue proxy."""
    _run([
        FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src_audio),
        "-c:a", "pcm_s16le", str(dst_wav),
    ])


def ffprobe_audio(path):
    cmd = [
        FFPROBE, "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_name,sample_rate,channels,duration:format=duration",
        "-of", "json", str(path),
    ]
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if r.returncode != 0:
        raise RuntimeError("ffprobe failed for " + str(path) + "\n" + r.stderr)
    data = json.loads(r.stdout)
    st = data["streams"][0]
    dur = st.get("duration") or data.get("format", {}).get("duration")
    return {
        "codec": st.get("codec_name"),
        "sample_rate": int(st.get("sample_rate", 0)),
        "channels": int(st.get("channels", 0)),
        "duration": float(dur),
    }


def master_to_ogg(src_wav, dst_ogg, target, duration, quality, channels,
                  tolerance=0.2, allow_proxy=False):
    """Measure, gain-normalize, true-peak-limit and encode one file.

    For files shorter than 0.4 s (or with an undefined BS.1770 result) a
    looped proxy is used: the encoded cue is decoded to PCM and that PCM is
    repeated back-to-back to at least 2 s before ebur128 runs.  Looping the
    OGG bitstream itself is avoided because ffmpeg's -stream_loop can insert
    boundary artifacts on sub-second Vorbis streams.  True peak is always
    measured on the real OGG file.
    """
    actual_I, actual_TP = measure_loudness(src_wav)
    proxy = False
    loops = 1
    base_I, base_TP = actual_I, actual_TP
    if allow_proxy and (duration < 0.4 or actual_I <= -69.5):
        proxy = True
        loops = max(2, int(math.ceil(2.0 / max(duration, 0.01))))
        base_I, base_TP = measure_loudness(src_wav, loops)
    gain = target - base_I
    limit = 0.86
    attempts = []
    best = None
    for attempt in range(1, 12):
        encode_ogg(src_wav, dst_ogg, gain, limit, quality, channels)
        actual_I, actual_TP = measure_loudness(dst_ogg)
        if proxy:
            proxy_wav = str(src_wav) + ".proxy.wav"
            decode_to_wav(dst_ogg, proxy_wav)
            I, _proxy_tp = measure_loudness(proxy_wav, loops)
            TP = actual_TP
        else:
            I, TP = actual_I, actual_TP
        err = abs(I - target)
        a = {
            "attempt": attempt, "gain": gain, "limit": limit, "I": I, "TP": TP,
            "err": err, "feasible": TP <= -1.0,
        }
        attempts.append(a)
        if a["feasible"] and (best is None or err < best["err"]):
            best = a
        if a["feasible"] and err <= tolerance:
            break
        if TP > -1.0:
            limit = max(0.45, limit - 0.025)
            continue
        gain += target - I
    if best is None:
        best = min(attempts, key=lambda x: (x["TP"], x["err"]))
    # guarantee the file on disk is the best-scoring deterministic encode
    encode_ogg(src_wav, dst_ogg, best["gain"], best["limit"], quality, channels)
    final_actual_I, final_actual_TP = measure_loudness(dst_ogg)
    if proxy:
        proxy_wav = str(src_wav) + ".proxy.wav"
        decode_to_wav(dst_ogg, proxy_wav)
        final_I, _proxy_tp = measure_loudness(proxy_wav, loops)
        final_TP = final_actual_TP
    else:
        final_I, final_TP = final_actual_I, final_actual_TP
    return {
        "I": final_I, "TP": final_TP, "actual_I": final_actual_I,
        "actual_TP": final_actual_TP, "proxy": proxy, "loops": loops,
        "gain": best["gain"], "limit": best["limit"], "attempts": len(attempts),
        "hit_target": abs(final_I - target) <= tolerance,
        "peak_ok": final_TP <= -1.0,
    }




# --------------------------------------------------------------------------
# Required cue catalog / mapping (M3 #163)
# --------------------------------------------------------------------------
MUSIC_SLUGS = [
    "field-glimmerwood",
    "field-mirewood",
    "field-harborline",
    "field-canopy",
    "field-cinderworks",
    "field-sunscar",
    "field-cinder-caldera",
    "field-frostveil",
    "field-wayfarer",
    "field-tideglass",
    "field-spireward",
    "field-skyreach",
    "field-deepreach",
    "battle-league",
    "battle-legendary",
    "battle-seam",
    "harborline",
    "facility",
    "credits",
]
STINGER_SLUGS = ["completion"]
SFX_SLUGS = [
    "menu-open",
    "menu-close",
    "bag-open",
    "party-open",
    "pc-open",
    "tab-move",
    "screen-transition",
    "door",
    "stairs",
    "pickup",
    "field-heal",
    "waypoint",
    "bike-dash",
    "run-away",
    "stat-up",
    "stat-down",
    "status-tick",
    "low-hp",
    "move-miss",
    "super-effective",
    "not-very-effective",
    "badge-get",
    "quest-update",
    "tm-learn",
]

CUE_SUBJECTS = {
    "field-glimmerwood": "Glimmerwood",
    "field-mirewood": "Mirewood Basin",
    "field-harborline": "the Harborline field route",
    "field-canopy": "Canopy Reach",
    "field-cinderworks": "Cinderworks",
    "field-sunscar": "Sunscar Badlands",
    "field-cinder-caldera": "Cinder Caldera",
    "field-frostveil": "Frostveil Highlands",
    "field-wayfarer": "Wayfarer Ruins",
    "field-tideglass": "Tideglass Archipelago",
    "field-spireward": "Spireward Range",
    "field-skyreach": "Skyreach Spires",
    "field-deepreach": "Deepreach",
    "battle-league": "the League gauntlet",
    "battle-legendary": "a Legendary/Mythical confrontation",
    "battle-seam": "the Seam",
    "harborline": "Harborline settlement",
    "facility": "healing, shop and storage facilities",
    "credits": "the completion credits",
    "completion": "any Completion track",
    "menu-open": "opening a menu",
    "menu-close": "closing a menu",
    "bag-open": "opening the bag",
    "party-open": "opening the party screen",
    "pc-open": "opening PC storage",
    "tab-move": "moving between tabs",
    "screen-transition": "a screen transition",
    "door": "passing through a door",
    "stairs": "climbing stairs",
    "pickup": "collecting a world pickup",
    "field-heal": "a field heal",
    "waypoint": "using a waypoint",
    "bike-dash": "bike dashing",
    "run-away": "running from a wild battle",
    "stat-up": "a stat increase",
    "stat-down": "a stat decrease",
    "status-tick": "a status condition tick",
    "low-hp": "the low-HP warning",
    "move-miss": "a move missing",
    "super-effective": "a super-effective hit",
    "not-very-effective": "a not-very-effective hit",
    "badge-get": "earning a badge",
    "quest-update": "a quest update",
    "tm-learn": "learning a TM move",
}


def required_entries_meta():
    entries = []
    for slug in MUSIC_SLUGS:
        entries.append({"id": f"music:{slug}", "file": f"audio/music/{slug}.ogg",
                        "loop": True, "group": "music"})
    for slug in STINGER_SLUGS:
        entries.append({"id": f"stinger:{slug}", "file": f"audio/stingers/{slug}.ogg",
                        "loop": False, "group": "stingers"})
    for slug in SFX_SLUGS:
        entries.append({"id": f"sfx:{slug}", "file": f"audio/sfx/{slug}.ogg",
                        "loop": False, "group": "sfx"})
    return entries


def entry_source(meta):
    slug = meta["id"].split(":", 1)[1]
    subject = CUE_SUBJECTS[slug]
    if meta["group"] == "music":
        return f"AI-generated original T0 music loop for {subject} (M3 #163)"
    if meta["group"] == "stingers":
        return f"AI-generated original T0 completion fanfare for {subject} (M3 #163)"
    return f"AI-generated original T0 sound effect for {subject} (M3 #163)"


def build_mapping():
    entries = []
    for meta in required_entries_meta():
        path_file = ASSET_FILES / meta["file"]
        if not path_file.exists():
            raise FileNotFoundError(str(path_file))
        info = ffprobe_audio(path_file)
        dur = round(info["duration"], 3)
        entries.append({
            "id": meta["id"],
            "file": meta["file"],
            "format": "ogg",
            "durationSeconds": dur,
            "loop": bool(meta["loop"]),
            "loopStartSeconds": 0,
            "loopEndSeconds": dur,
            "channels": info["channels"],
            "sampleRate": info["sample_rate"],
            "authorship": "ai-generated",
            "source": entry_source(meta),
        })
    return {"schemaVersion": 1, "issue": 163, "entries": entries}


def write_mapping():
    mapping = build_mapping()
    MAPPING_PATH.write_text(json.dumps(mapping, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return mapping


# ==========================================================================
# BUILD DRIVER
# ==========================================================================
def render_stereo_worker(task):
    kind, name, workdir = task
    builder = MUSIC_BUILDERS[name] if kind == "music" else STINGER_BUILDERS[name]
    m = builder()
    path = os.path.join(workdir, f"{kind}-{name}.wav")
    write_stereo_wav(path, m.L, m.R, one_shot=(kind != "music"), peak_target=0.90)
    return {"kind": kind, "name": name, "wav": path, "duration": m.duration, "peak": m.peak()}


def _parse_groups(text):
    if not text or text.strip().lower() == "all":
        return {"music", "stingers", "sfx"}
    groups = {g.strip().lower() for g in text.split(",") if g.strip()}
    valid = {"music", "stingers", "sfx"}
    bad = groups - valid
    if bad:
        raise SystemExit("unknown --only group(s): " + ", ".join(sorted(bad)))
    return groups


def _list_cues():
    for meta in required_entries_meta():
        print(f"{meta['group']:8s} {meta['id']:32s} {meta['file']}")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Generate the M3 original audio catalogue (#163)")
    parser.add_argument("--only", default="all",
                        help="comma-separated groups: music,stingers,sfx (default: all)")
    parser.add_argument("--jobs", type=int, default=min(4, os.cpu_count() or 1))
    parser.add_argument("--no-mapping", action="store_true")
    parser.add_argument("--keep-work", action="store_true")
    parser.add_argument("--list-cues", action="store_true")
    args = parser.parse_args(argv)
    if args.list_cues:
        _list_cues()
        return 0
    groups = _parse_groups(args.only)
    jobs = max(1, args.jobs)
    for sub in ("music", "stingers", "sfx"):
        (OUT_AUDIO / sub).mkdir(parents=True, exist_ok=True)
    workdir = tempfile.mkdtemp(prefix="pw-m3-audio-")
    print(f"workdir: {workdir}", flush=True)
    summary = {"files": [], "errors": []}
    try:
        # ---- stereo cues: music + stingers (parallel render) --------------
        stereo_tasks = []
        if "music" in groups:
            stereo_tasks += [("music", slug, workdir) for slug in MUSIC_SLUGS]
        if "stingers" in groups:
            stereo_tasks += [("stinger", slug, workdir) for slug in STINGER_SLUGS]
        stereo_results = {}
        if stereo_tasks:
            if jobs > 1 and len(stereo_tasks) > 1:
                with ProcessPoolExecutor(max_workers=min(jobs, len(stereo_tasks))) as ex:
                    futs = [ex.submit(render_stereo_worker, t) for t in stereo_tasks]
                    for fut in as_completed(futs):
                        res = fut.result()
                        stereo_results[(res["kind"], res["name"])] = res
                        print(f"rendered {res['kind']} {res['name']} ({res['duration']:.3f}s, peak {res['peak']:.3f})", flush=True)
            else:
                for t in stereo_tasks:
                    res = render_stereo_worker(t)
                    stereo_results[(res["kind"], res["name"])] = res
                    print(f"rendered {res['kind']} {res['name']} ({res['duration']:.3f}s, peak {res['peak']:.3f})", flush=True)

        for kind, slugs in (("music", MUSIC_SLUGS), ("stinger", STINGER_SLUGS)):
            group = "music" if kind == "music" else "stingers"
            if group not in groups:
                continue
            for slug in slugs:
                res = stereo_results[(kind, slug)]
                dst = OUT_AUDIO / ("music" if kind == "music" else "stingers") / f"{slug}.ogg"
                info = master_to_ogg(
                    res["wav"], dst, target=-16.0, duration=res["duration"],
                    quality=(4 if kind == "music" else 5), channels=2, tolerance=0.15,
                    allow_proxy=False,
                )
                summary["files"].append({"id": f"{kind}:{slug}", **info, "duration": res["duration"]})
                print(f"mastered {kind}:{slug}: I={info['I']:.2f} LUFS TP={info['TP']:.2f} dBTP "
                      f"gain={info['gain']:+.2f}dB attempts={info['attempts']}", flush=True)

        # ---- SFX -----------------------------------------------------------
        if "sfx" in groups:
            for slug, fn in SFX_BUILDERS:
                buf, _dur = fn()
                buf = prepend_one_shot_lead_in(buf)
                buf = pad_one_shot_tail(buf)
                dur = len(buf) / SR
                wav = os.path.join(workdir, f"sfx-{slug}.wav")
                write_mono_wav(wav, buf, one_shot=True, peak_target=0.90)
                dst = OUT_AUDIO / "sfx" / f"{slug}.ogg"
                info = master_to_ogg(wav, dst, target=-18.0, duration=dur, quality=4,
                                     channels=1, tolerance=0.3, allow_proxy=True)
                summary["files"].append({"id": f"sfx:{slug}", **info, "duration": dur})
                print(f"mastered sfx:{slug}: I={info['I']:.2f} LUFS "
                      f"({'proxy' if info['proxy'] else 'actual'}) TP={info['TP']:.2f} dBTP "
                      f"gain={info['gain']:+.2f}dB attempts={info['attempts']}", flush=True)
    finally:
        if args.keep_work:
            print("kept workdir:", workdir, flush=True)
        else:
            shutil.rmtree(workdir, ignore_errors=True)

    # mapping (full catalogue only when every file exists)
    if not args.no_mapping:
        try:
            mapping = write_mapping()
            print(f"{MAPPING_PATH.name}: {len(mapping['entries'])} entries -> {MAPPING_PATH}", flush=True)
        except FileNotFoundError as exc:
            print("mapping not written (some cue files absent):", exc, flush=True)

    # summary
    if summary["files"]:
        bad_i = [f for f in summary["files"] if not f["hit_target"]]
        bad_tp = [f for f in summary["files"] if not f["peak_ok"]]
        print(f"mastered files this run: {len(summary['files'])}; "
              f"target misses: {len(bad_i)}; true-peak misses: {len(bad_tp)}", flush=True)
        for f in bad_i:
            print(f"  loudness miss {f['id']}: I={f['I']:.2f} "
                  f"({'proxy' if f['proxy'] else 'actual'})", flush=True)
        for f in bad_tp:
            print(f"  true-peak miss {f['id']}: TP={f['TP']:.2f}", flush=True)
        if bad_i or bad_tp:
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
