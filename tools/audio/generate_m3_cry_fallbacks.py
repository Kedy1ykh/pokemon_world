#!/usr/bin/env python3
"""Deterministic generator for the M3 full cry-fallback bank (issue #164).

Synthesizes the form-keyed fallback cry for every canonical form whose file is
missing from ``content/assets/files/audio/cry-fallback/``:

    content/assets/files/audio/cry-fallback/<formKey>.ogg
    tools/audio/m3-cry-fallback-mapping.json

The synthesis is the M1 ``build_cry`` design from the #86 first-build audio
pack, unchanged: the seed is derived from the form key, canonical types, base
stats and weight, and the signal is original procedural synthesis (no samples,
no generative-model audio inputs). Existing files are never overwritten by the
default run, so the 86 slice fallbacks and their manifest provenance remain
byte-identical.

This script is an offline authoring tool. It is not part of the pnpm gate and
is never loaded by runtime code. The generator writes only files and its
reviewable mapping; it never edits the manifests, credits or coverage report.

Run:

    python3 tools/audio/generate_m3_cry_fallbacks.py
    python3 tools/audio/generate_m3_cry_fallbacks.py --verify-only

Needs Python 3.10+ and ffmpeg/ffprobe on PATH (override with --ffmpeg and
--ffprobe).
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
import tempfile
import wave
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT_AUDIO = ROOT / "content" / "assets" / "files" / "audio"
CANONICAL_FORMS_DIR = ROOT / "content" / "pokemon" / "canonical" / "forms"
MAPPING_PATH = HERE / "m3-cry-fallback-mapping.json"
MANIFEST_PATH = ROOT / "content" / "assets" / "manifest" / "cries.json"

FFMPEG = os.environ.get("FFMPEG", "/usr/bin/ffmpeg")
FFPROBE = os.environ.get("FFPROBE", "/usr/bin/ffprobe")

SR = 48000
TBL_N = 2048
TBL_MASK = TBL_N - 1
TWO_PI = math.pi * 2.0
SINE_TABLE = [math.sin(TWO_PI * i / TBL_N) for i in range(TBL_N)]

# M1 #86 first-build fallback lead-in (seconds).
CRY_LEAD_IN = 0.005


# --------------------------------------------------------------------------
# Deterministic RNG and noise bed (identical to the M1 audio generator)
# --------------------------------------------------------------------------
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


# --------------------------------------------------------------------------
# Cry synthesis (build_cry from the #86 generator, extended to all forms)
# --------------------------------------------------------------------------
TYPE_TRAITS = {
    "normal": {"pitch": 0.0, "bright": 0.45, "noise": 0.20, "trem": 0.25, "vib": 0.45, "rough": 0.25},
    "fire": {"pitch": 1.0, "bright": 0.65, "noise": 0.45, "trem": 0.35, "vib": 0.35, "rough": 0.45},
    "water": {"pitch": -1.0, "bright": 0.40, "noise": 0.35, "trem": 0.30, "vib": 0.55, "rough": 0.20},
    "grass": {"pitch": 0.0, "bright": 0.50, "noise": 0.30, "trem": 0.25, "vib": 0.45, "rough": 0.20},
    "electric": {"pitch": 3.0, "bright": 0.90, "noise": 0.25, "trem": 0.70, "vib": 0.80, "rough": 0.60},
    "ice": {"pitch": 2.0, "bright": 0.80, "noise": 0.20, "trem": 0.20, "vib": 0.70, "rough": 0.15},
    "fighting": {"pitch": -2.0, "bright": 0.35, "noise": 0.35, "trem": 0.30, "vib": 0.20, "rough": 0.65},
    "poison": {"pitch": -1.0, "bright": 0.30, "noise": 0.55, "trem": 0.35, "vib": 0.30, "rough": 0.60},
    "ground": {"pitch": -3.0, "bright": 0.25, "noise": 0.40, "trem": 0.20, "vib": 0.15, "rough": 0.55},
    "flying": {"pitch": 3.5, "bright": 0.75, "noise": 0.35, "trem": 0.30, "vib": 0.60, "rough": 0.20},
    "psychic": {"pitch": 2.0, "bright": 0.85, "noise": 0.15, "trem": 0.45, "vib": 0.85, "rough": 0.15},
    "bug": {"pitch": 1.5, "bright": 0.55, "noise": 0.45, "trem": 0.55, "vib": 0.35, "rough": 0.45},
    "rock": {"pitch": -3.0, "bright": 0.30, "noise": 0.50, "trem": 0.20, "vib": 0.15, "rough": 0.65},
    "ghost": {"pitch": -1.5, "bright": 0.25, "noise": 0.60, "trem": 0.55, "vib": 0.70, "rough": 0.30},
    "dragon": {"pitch": -2.0, "bright": 0.60, "noise": 0.40, "trem": 0.35, "vib": 0.30, "rough": 0.75},
    "dark": {"pitch": -2.5, "bright": 0.30, "noise": 0.50, "trem": 0.40, "vib": 0.30, "rough": 0.65},
    "steel": {"pitch": -1.0, "bright": 0.85, "noise": 0.30, "trem": 0.35, "vib": 0.45, "rough": 0.50},
    "fairy": {"pitch": 3.0, "bright": 0.85, "noise": 0.15, "trem": 0.30, "vib": 0.80, "rough": 0.15},
}


def cry_types(record):
    types = list(record.get("types", ["normal"]))
    return types or ["normal"]


def blend_type_traits(types):
    p = TYPE_TRAITS.get(types[0], TYPE_TRAITS["normal"])
    if len(types) > 1:
        s = TYPE_TRAITS.get(types[1], TYPE_TRAITS["normal"])
        return {k: 0.62 * p[k] + 0.38 * s[k] for k in p}
    return dict(p)


def build_cry(form_key, record):
    """Synthesize one form-keyed fallback cry; exact M1 build_cry algorithm."""
    types = cry_types(record)
    stats = record.get("baseStats", {})
    weight = float(record.get("weightKg", 5.0) or 5.0)
    weight = max(0.1, min(weight, 500.0))
    spe = float(stats.get("spe", 60))
    bst_sig = ",".join(f"{k}:{stats[k]}" for k in sorted(stats))
    seed = rng_from("cry-fallback", form_key, *types, bst_sig, f"{weight:.2f}")
    rng = RNG(seed)
    tr = blend_type_traits(types)

    # duration: seed + weight + brightness-derived
    dur = 0.43 + 0.32 * rng.random() + 0.0010 * min(weight, 120.0) + 0.10 * (1.0 - tr["bright"])
    dur = max(0.34, min(0.98, dur))
    n = int(round(dur * SR))
    dur = n / SR

    # fundamental: seed + type pitch + speed + weight
    semi = (tr["pitch"] + (spe - 65.0) / 45.0 - 0.75 * math.log2(weight / 5.0)
            + rng.uniform(-2.2, 2.2))
    f0 = max(140.0, min(1050.0, 420.0 * 2.0 ** (semi / 12.0)))

    # pitch contour chosen by seed, then tilted by type brightness / roughness
    arch = int(rng.random() * 4.0)
    if arch == 0:  # rising chirp
        p0, p1, p2 = rng.uniform(-4.0, -0.5), rng.uniform(2.0, 7.0), rng.uniform(-2.0, 3.0)
    elif arch == 1:  # falling growl
        p0, p1, p2 = rng.uniform(0.0, 4.0), rng.uniform(0.0, 3.0), rng.uniform(-10.0, -3.0)
    elif arch == 2:  # wail
        p0, p1, p2 = rng.uniform(-2.0, 1.0), rng.uniform(4.0, 9.0), rng.uniform(-1.0, 3.0)
    else:  # warble / sway
        p0, p1, p2 = rng.uniform(-1.0, 2.0), rng.uniform(0.0, 5.0), rng.uniform(-4.0, 2.0)
    p1 += (tr["bright"] - 0.5) * 3.0
    p2 -= (tr["rough"] - 0.3) * 4.0
    peak_u = rng.uniform(0.24, 0.62)

    # oscillator choice, weighted by type traits
    r = rng.random()
    if tr["bright"] > 0.65:
        wave = "pulse" if r < 0.75 else "saw"
    elif tr["rough"] > 0.55:
        wave = "saw" if r < 0.70 else "pulse"
    else:
        wave = "tri" if r < 0.45 else ("pulse" if r < 0.75 else "saw")
    duty = rng.uniform(0.18, 0.48) if wave == "pulse" else 0.5
    sub_gain = tr["rough"] * rng.uniform(0.15, 0.42)
    hi_gain = tr["bright"] * rng.uniform(0.08, 0.26)
    noise_gain = tr["noise"] * rng.uniform(0.15, 0.50)

    # vibrato / tremolo / formants
    vib_rate = 4.0 + tr["vib"] * rng.uniform(3.0, 7.0)
    vib_cents = 6.0 + tr["vib"] * rng.uniform(10.0, 38.0)
    vib_depth = 2.0 ** (vib_cents / 1200.0) - 1.0
    trem_rate = 3.0 + tr["trem"] * rng.uniform(4.0, 12.0)
    trem_depth = tr["trem"] * rng.uniform(0.18, 0.46)
    F1 = 420.0 + 1300.0 * tr["bright"] + rng.uniform(-150.0, 250.0) + (spe - 65.0) * 2.0
    F1 = max(300.0, min(2400.0, F1))
    F1_end = F1 * (0.65 + 0.7 * rng.random()) + (p2 - p0) * 28.0
    F1_end = max(280.0, min(2600.0, F1_end))
    F2 = 1400.0 + 2200.0 * tr["bright"] + rng.uniform(-200.0, 400.0)
    F2 = max(1100.0, min(4600.0, F2))
    F2_end = F2 * (0.80 + 0.40 * rng.random())
    F2_end = max(1000.0, min(4800.0, F2_end))
    Q1 = 1.2 + 2.5 * tr["rough"] + rng.uniform(0.0, 0.8)
    Q2 = 1.5 + 1.5 * tr["bright"] + rng.uniform(0.0, 1.0)
    q1 = 1.0 / Q1
    q2 = 1.0 / Q2

    # ADSR-ish envelope
    release = min(0.20, 0.055 + rng.uniform(0.0, 0.10) + 0.05 * tr["rough"])
    gate_sec = max(0.20, dur - release)
    attack = min(0.008 + rng.uniform(0.0, 0.05) + 0.03 * tr["noise"], gate_sec * 0.30)
    decay = min(0.18 + rng.uniform(0.0, 0.22), gate_sec * 0.38)
    sustain = rng.uniform(0.55, 0.95)
    gate_n = max(1, int(round(gate_sec * SR)))
    r_n = max(16, n - gate_n)
    a_n = max(1, int(round(attack * SR)))
    d_n = max(1, int(round(decay * SR)))

    def env_at(i):
        if i < a_n:
            return i / a_n
        if i < a_n + d_n:
            return 1.0 - (1.0 - sustain) * ((i - a_n) / d_n)
        return sustain

    env_gate = env_at(gate_n)

    # filter coefficients (Chamberlin state-variable bandpasses), linearly swept
    f1a = 2.0 * math.sin(math.pi * F1 / SR)
    f1b = 2.0 * math.sin(math.pi * F1_end / SR)
    f2a = 2.0 * math.sin(math.pi * F2 / SR)
    f2b = 2.0 * math.sin(math.pi * F2_end / SR)

    buf = [0.0] * n
    main_ph = 0.0
    low1 = band1 = 0.0
    low2 = band2 = 0.0
    sub_ph = 0.0
    noise_off = (seed + 131) % NOISE_LEN
    lfo_ph = 0.0
    trem_ph = 0.0
    lfo_inc = vib_rate / SR
    trem_inc = trem_rate / SR
    # precompute per-sample constants
    inv_sr = 1.0 / SR
    for i in range(n):
        t = i * inv_sr
        u = i / n
        if u < peak_u:
            p = p0 + (p1 - p0) * (u / peak_u)
        else:
            p = p1 + (p2 - p1) * ((u - peak_u) / (1.0 - peak_u))
        # vibrato
        lfo = math.sin(TWO_PI * lfo_ph)
        lfo_ph += lfo_inc
        if lfo_ph >= 1.0:
            lfo_ph -= 1.0
        f = f0 * (2.0 ** ((p + (0.0)) / 12.0)) * (1.0 + vib_depth * lfo)
        ph_inc = f * inv_sr
        main_ph += ph_inc
        if main_ph >= 1.0:
            main_ph -= 1.0
        x1 = _wave_value(main_ph, wave, duty)
        # subharmonic (octave below) and upper harmonic (octave above)
        x_sub = _wave_value((main_ph * 0.5) % 1.0, "saw", 0.5) if sub_gain > 0.001 else 0.0
        x_hi = _wave_value((main_ph * 2.0) % 1.0, "sine", 0.5) if hi_gain > 0.001 else 0.0
        nz = NOISE_BUF[(noise_off + i) % NOISE_LEN]
        src = x1 + sub_gain * x_sub + hi_gain * x_hi + noise_gain * nz
        # state-variable bandpass 1
        k1 = f1a + (f1b - f1a) * u
        low1 += k1 * band1
        high1 = src - low1 - q1 * band1
        band1 += k1 * high1
        # state-variable bandpass 2
        k2 = f2a + (f2b - f2a) * u
        low2 += k2 * band2
        high2 = src - low2 - q2 * band2
        band2 += k2 * high2
        v = 0.30 * src + 0.95 * band1 + 0.28 * band2 + 0.10 * low1
        # envelope
        if i < gate_n:
            e = env_at(i)
        else:
            e = env_gate * (1.0 - (i - gate_n) / r_n)
        # optional slow type tremolo
        if trem_depth > 0.001:
            trem = 1.0 - trem_depth * (0.5 + 0.5 * math.sin(TWO_PI * trem_ph))
            trem_ph += trem_inc
            if trem_ph >= 1.0:
                trem_ph -= 1.0
            e *= trem
        buf[i] = v * e
    return buf, dur


# --------------------------------------------------------------------------
# WAV, loudness mastering and Ogg encode (M1 helpers)
# --------------------------------------------------------------------------
_I_RE = re.compile(r"I:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+LUFS")
_TP_RE = re.compile(r"Peak:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+dBFS")


def _fade_out(samples, ms=3.0):
    n = min(len(samples), int(round(ms * SR / 1000.0)))
    if n <= 1:
        return
    for i in range(n):
        samples[-n + i] *= 1.0 - (i + 1) / n


def prepend_one_shot_lead_in(samples, lead_in):
    """Small silent lead-in so Vorbis pre-echo does not land on the first edge."""
    return [0.0] * int(round(lead_in * SR)) + samples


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
    looped proxy is used on decoded PCM, as in the M1 pack.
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
# Corpus and mapping
# --------------------------------------------------------------------------
def load_canonical_forms():
    forms = {}
    for path in sorted(CANONICAL_FORMS_DIR.glob("gen-*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        forms.update(data.get("records", {}))
    return forms


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def fallback_path(form_key: str) -> Path:
    return OUT_AUDIO / "cry-fallback" / f"{form_key}.ogg"


def mapping_entry(form_key: str) -> dict:
    path = fallback_path(form_key)
    info = ffprobe_audio(path)
    duration = round(info["duration"], 3)
    return {
        "id": f"cry-fallback:{form_key}",
        "formKey": form_key,
        "file": f"audio/cry-fallback/{form_key}.ogg",
        "format": "ogg",
        "durationSeconds": duration,
        "sampleRate": info["sample_rate"],
        "channels": info["channels"],
        "sha256": sha256_file(path),
    }


def write_mapping(forms) -> dict:
    entries = [mapping_entry(key) for key in sorted(forms)]
    mapping = {"entries": entries}
    MAPPING_PATH.write_text(
        json.dumps(mapping, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return mapping


def render_missing(task):
    form_key, record = task
    dst = fallback_path(form_key)
    if dst.exists():
        return {"formKey": form_key, "skipped": True}
    workdir = tempfile.mkdtemp(prefix="pw-cry-")
    try:
        buf, _dur = build_cry(form_key, record)
        buf = prepend_one_shot_lead_in(buf, CRY_LEAD_IN)
        dur = len(buf) / SR
        wav = os.path.join(workdir, f"cry-{form_key}.wav")
        write_mono_wav(wav, buf, one_shot=True, peak_target=0.90)
        info = master_to_ogg(
            wav, dst, target=-18.0, duration=dur, quality=3,
            channels=1, tolerance=0.3, allow_proxy=True,
        )
        return {
            "formKey": form_key,
            "skipped": False,
            "duration": round(dur, 3),
            "I": info["I"],
            "TP": info["TP"],
            "hit_target": info["hit_target"],
            "peak_ok": info["peak_ok"],
        }
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def existing_fallback_keys(forms) -> list[str]:
    return [key for key in sorted(forms) if fallback_path(key).exists()]


def verify_existing(forms) -> int:
    mapping = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    by_id = {entry["id"]: entry for entry in mapping.get("entries", [])}
    errors = []
    for form_key in sorted(forms):
        path = fallback_path(form_key)
        entry = by_id.get(f"cry-fallback:{form_key}")
        if not path.exists():
            errors.append(f"missing file: {path}")
            continue
        if entry is None:
            errors.append(f"missing mapping entry: cry-fallback:{form_key}")
            continue
        info = ffprobe_audio(path)
        if round(info["duration"], 3) != entry["durationSeconds"]:
            errors.append(
                f"duration mismatch for {form_key}: "
                f"{round(info['duration'], 3)} != {entry['durationSeconds']}"
            )
        if info["codec"] != "vorbis" or info["sample_rate"] != 48000 or info["channels"] != 1:
            errors.append(
                f"format mismatch for {form_key}: "
                f"{info['codec']}/{info['sample_rate']}/{info['channels']}"
            )
        if sha256_file(path) != entry["sha256"]:
            errors.append(f"digest mismatch for {form_key}")
    if len(by_id) != len(forms):
        errors.append(
            f"mapping covers {len(by_id)} ids, expected {len(forms)}"
        )
    for error in errors:
        print(error)
    print(
        f"verified {len(forms)} fallback cries: "
        f"{len(errors)} error(s)"
    )
    return 1 if errors else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate the M3 full cry-fallback bank (#164)"
    )
    parser.add_argument("--jobs", type=int, default=min(8, os.cpu_count() or 1))
    parser.add_argument("--force", action="store_true",
                        help="regenerate files that already exist")
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args(argv)

    forms = load_canonical_forms()
    if len(forms) != 1143:
        raise SystemExit(f"expected 1143 canonical forms, found {len(forms)}")

    if args.verify_only:
        if not MAPPING_PATH.exists():
            raise SystemExit(f"mapping missing: {MAPPING_PATH}")
        return verify_existing(forms)

    (OUT_AUDIO / "cry-fallback").mkdir(parents=True, exist_ok=True)
    for key in sorted(forms):
        if args.force:
            path = fallback_path(key)
            if path.exists():
                path.unlink()
    tasks = [(key, forms[key]) for key in sorted(forms)]
    jobs = max(1, args.jobs)
    completed = 0
    generated = 0
    with ProcessPoolExecutor(max_workers=jobs) as pool:
        futures = [pool.submit(render_missing, task) for task in tasks]
        for future in as_completed(futures):
            result = future.result()
            completed += 1
            if not result.get("skipped"):
                generated += 1
            if completed % 25 == 0 or completed == len(tasks):
                print(
                    f"cries: {completed}/{len(tasks)} "
                    f"(generated {generated}, last {result['formKey']})",
                    flush=True,
                )
                if not result.get("skipped") and not (
                    result.get("hit_target") and result.get("peak_ok")
                ):
                    print(
                        f"  warning {result['formKey']}: "
                        f"I={result.get('I')} TP={result.get('TP')}",
                        flush=True,
                    )
    mapping = write_mapping(forms)
    print(
        f"wrote {len(mapping['entries'])} mapping entries -> {MAPPING_PATH}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
