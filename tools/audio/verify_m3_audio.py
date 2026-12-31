#!/usr/bin/env python3
"""Independent verification of the M3 audio catalogue (#163).

Checks the 44 generated OGG files (19 loops, 1 completion stinger, 24 SFX)
against tools/audio/m3-audio-mapping.json, the authored audio manifest, and the
accepted #21 technical contract:

* mapping covers exactly the expected M3 ids; the manifest agrees on file,
  loop flags, duration and provenance; every id is a required slot;
* Ogg Vorbis, 48 kHz, expected channel count, no container tags;
* duration ranges per group and mapping duration matching ffprobe;
* ffmpeg ebur128 integrated loudness and true-peak targets;
* loop seam continuity and one-shot envelope edges after decoding;
* first-build audio budget over the frozen M1/M2 pin (<= 20 MB) and the
  uncapped full-corpus report;
* authorship recorded as ai-generated.

Audio cannot be auditioned by ear in this environment. This report is a
technical verification only. Not part of the pnpm gate; it needs ffmpeg.

Usage:
    python3 tools/audio/verify_m3_audio.py
    python3 tools/audio/verify_m3_audio.py --write-doc
"""
from __future__ import annotations

import argparse
import array
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSET_FILES = ROOT / "content" / "assets" / "files"
MAPPING_PATH = HERE / "m3-audio-mapping.json"
PIN_PATH = HERE / "first-build-audio-ids.json"
AUDIO_MANIFEST_PATH = ROOT / "content" / "assets" / "manifest" / "audio.json"
CRIES_MANIFEST_PATH = ROOT / "content" / "assets" / "manifest" / "cries.json"
REPORT_PATH = ROOT / "docs" / "m3-audio-verification.md"
FFMPEG = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"
FFPROBE = shutil.which("ffprobe") or "/usr/bin/ffprobe"

FIRST_BUILD_AUDIO_BUDGET = 20 * 1024 * 1024
LOUDNESS_TARGET = {"music": -16.0, "stingers": -16.0, "sfx": -18.0}
LOUDNESS_TOLERANCE_LU = 0.5
TRUE_PEAK_CEILING_DBTP = -1.0

FIELD_LOOP_IDS = {
    "music:field-canopy", "music:field-cinder-caldera", "music:field-cinderworks",
    "music:field-deepreach", "music:field-frostveil", "music:field-glimmerwood",
    "music:field-harborline", "music:field-mirewood", "music:field-skyreach",
    "music:field-spireward", "music:field-sunscar", "music:field-tideglass",
    "music:field-wayfarer",
}
BATTLE_LOOP_IDS = {
    "music:battle-league", "music:battle-legendary", "music:battle-seam",
}
SETTLEMENT_LOOP_IDS = {"music:harborline", "music:facility"}
CREDITS_ID = "music:credits"
STINGER_ID = "stinger:completion"
EXPECTED_SFX_IDS = {
    "sfx:menu-open", "sfx:menu-close", "sfx:bag-open", "sfx:party-open",
    "sfx:pc-open", "sfx:tab-move", "sfx:screen-transition", "sfx:door",
    "sfx:stairs", "sfx:pickup", "sfx:field-heal", "sfx:waypoint",
    "sfx:bike-dash", "sfx:run-away", "sfx:stat-up", "sfx:stat-down",
    "sfx:status-tick", "sfx:low-hp", "sfx:move-miss", "sfx:super-effective",
    "sfx:not-very-effective", "sfx:badge-get", "sfx:quest-update", "sfx:tm-learn",
}
EXPECTED_IDS = FIELD_LOOP_IDS | BATTLE_LOOP_IDS | SETTLEMENT_LOOP_IDS | {CREDITS_ID, STINGER_ID} | EXPECTED_SFX_IDS
EXPECTED_GROUP_COUNTS = {"music": 19, "stingers": 1, "sfx": 24}

MUSIC_EDGE_RMS_FLOOR_DB = -50.0
MUSIC_SEAM_STEP_MAX = 0.05
STINGER_EDGE_MAX = 0.01
STINGER_LAST20_MAX = 0.02
ONESHOT_FIRST5_MAX = 0.01
ONESHOT_LAST2_MAX = 0.03
ONESHOT_LAST_SAMPLE_MAX = 0.01

_I_RE = re.compile(r"I:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+LUFS")
_TP_RE = re.compile(r"Peak:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+dBFS")


def run(cmd):
    return subprocess.run([str(c) for c in cmd], stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def group_of(cid):
    prefix = cid.split(":", 1)[0]
    return {"music": "music", "stinger": "stingers", "sfx": "sfx"}[prefix]


def expected_loop(cid):
    return cid.startswith("music:")


def duration_range(cid):
    if cid in FIELD_LOOP_IDS or cid == CREDITS_ID:
        return (90.0, 120.0)
    if cid in BATTLE_LOOP_IDS or cid in SETTLEMENT_LOOP_IDS:
        return (60.0, 90.0)
    if cid == STINGER_ID:
        return (2.0, 5.0)
    return (0.08, 1.5)


def fmt(v, nd=2):
    if isinstance(v, float):
        if math.isinf(v):
            return "-inf" if v < 0 else "inf"
        if math.isnan(v):
            return "nan"
        return f"{v:.{nd}f}"
    return str(v)


def ebur128(path, loops=1):
    cmd = [FFMPEG, "-hide_banner", "-nostats"]
    if loops and loops > 1:
        cmd += ["-stream_loop", str(loops - 1)]
    cmd += ["-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"]
    r = run(cmd)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg ebur128 failed for %s: %s" % (path, r.stderr[-1000:]))
    tail = r.stderr
    pos = tail.rfind("Integrated loudness:")
    if pos >= 0:
        tail = tail[pos:]
    is_ = _I_RE.findall(tail)
    tps = _TP_RE.findall(tail)
    if not is_ or not tps:
        raise RuntimeError("could not parse ffmpeg ebur128 output for " + str(path))
    return float(is_[-1]), float(tps[-1])


def ffprobe_info(path):
    cmd = [
        FFPROBE, "-v", "error", "-select_streams", "a:0", "-show_entries",
        "stream=codec_name,sample_rate,channels,duration:format=duration:format_tags",
        "-of", "json", str(path),
    ]
    r = run(cmd)
    if r.returncode != 0:
        raise RuntimeError("ffprobe failed for %s: %s" % (path, r.stderr[-1000:]))
    data = json.loads(r.stdout or "{}")
    streams = data.get("streams") or []
    if not streams:
        raise RuntimeError("ffprobe found no audio stream in " + str(path))
    st = streams[0]
    fmt_data = data.get("format") or {}
    dur = st.get("duration")
    if dur in (None, "N/A"):
        dur = fmt_data.get("duration")
    return {
        "codec": st.get("codec_name"),
        "sample_rate": int(st.get("sample_rate", 0) or 0),
        "channels": int(st.get("channels", 0) or 0),
        "duration": float(dur),
        "tags": fmt_data.get("tags") or {},
    }


def decode_wav(src, dst):
    r = run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
             "-c:a", "pcm_s16le", str(dst)])
    if r.returncode != 0:
        raise RuntimeError("decode failed for %s: %s" % (src, r.stderr[-1000:]))
    with wave.open(str(dst), "rb") as w:
        ch = w.getnchannels()
        sr = w.getframerate()
        raw = w.readframes(w.getnframes())
    arr = array.array("h")
    arr.frombytes(raw)
    return sr, ch, arr


def proxy_loudness(ogg, duration, tmp_dir, name):
    """Accepted PCM-loop proxy for sub-0.4 s one-shots: decode the real OGG to
    PCM, then measure that PCM looped back-to-back by the WAV bitstream."""
    loops = max(2, int(math.ceil(2.0 / max(duration, 0.01))))
    wav = Path(tmp_dir) / f"{name}.proxy.wav"
    decode_wav(ogg, wav)
    value, _ = ebur128(wav, loops)
    return value, loops


def rms_db_of_slice(arr, start_frame, end_frame, ch, channel=0):
    i0 = start_frame * ch + channel
    i1 = end_frame * ch + channel
    seg = arr[i0:i1:ch]
    if not seg:
        return -999.0
    ss = 0
    for v in seg:
        ss += v * v
    rms = math.sqrt(ss / len(seg)) / 32768.0
    return 20.0 * math.log10(max(rms, 1e-12))


def edge_metrics(group, arr, ch, sr):
    frames = len(arr) // ch
    m = {}
    if group == "music":
        w = min(frames, int(round(0.10 * sr)))
        m["rms_first100_db"] = rms_db_of_slice(arr, 0, w, ch, 0)
        m["rms_last100_db"] = rms_db_of_slice(arr, frames - w, frames, ch, 0)
        seams = [abs(arr[c] - arr[(frames - 1) * ch + c]) / 32768.0 for c in range(ch)]
        m["seam_step"] = max(seams)
        m["seam_ok"] = (
            m["seam_step"] <= MUSIC_SEAM_STEP_MAX
            and m["rms_first100_db"] > MUSIC_EDGE_RMS_FLOOR_DB
            and m["rms_last100_db"] > MUSIC_EDGE_RMS_FLOOR_DB
        )
        return m
    first_sample = max(abs(arr[c]) for c in range(ch)) / 32768.0
    last_sample = max(abs(arr[(frames - 1) * ch + c]) for c in range(ch)) / 32768.0
    n_first5 = min(len(arr), max(1, int(round(0.005 * sr))) * ch)
    n_last2 = min(len(arr), max(1, int(round(0.002 * sr))) * ch)
    n_last20 = min(len(arr), max(1, int(round(0.020 * sr))) * ch)
    first5 = max(abs(v) for v in arr[:n_first5]) / 32768.0
    last2 = max(abs(v) for v in arr[-n_last2:]) / 32768.0
    last20 = max(abs(v) for v in arr[-n_last20:]) / 32768.0
    m.update({"first_sample": first_sample, "last_sample": last_sample,
              "first5_max": first5, "last2_max": last2, "last20_max": last20})
    if group == "stingers":
        m["edge_ok"] = (
            first_sample <= STINGER_EDGE_MAX
            and last_sample <= STINGER_EDGE_MAX
            and last20 <= STINGER_LAST20_MAX
        )
    else:
        m["edge_ok"] = (
            first_sample <= STINGER_EDGE_MAX
            and last_sample <= ONESHOT_LAST_SAMPLE_MAX
            and first5 <= ONESHOT_FIRST5_MAX
            and last2 <= ONESHOT_LAST2_MAX
        )
    return m


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-doc", action="store_true")
    args = parser.parse_args(argv)

    mapping = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    entries = mapping["entries"]
    audio_manifest = json.loads(AUDIO_MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest_by_id = {e["id"]: e for e in audio_manifest["entries"]}
    cries_manifest = json.loads(CRIES_MANIFEST_PATH.read_text(encoding="utf-8"))
    pin = json.loads(PIN_PATH.read_text(encoding="utf-8"))
    errors = []
    warnings = []

    # --- mapping / manifest structure -------------------------------------
    ids = [e["id"] for e in entries]
    if len(ids) != len(set(ids)):
        errors.append("mapping has duplicate ids")
    if set(ids) != EXPECTED_IDS:
        errors.append("mapping id set differs from the expected 44 M3 cues")
    groups = {g: 0 for g in EXPECTED_GROUP_COUNTS}
    for e in entries:
        groups[group_of(e["id"])] += 1
        manifest = manifest_by_id.get(e["id"])
        if manifest is None:
            errors.append(f"manifest is missing {e['id']}")
            continue
        if e["id"] not in audio_manifest["requiredSlots"]:
            errors.append(f"{e['id']} is not a required slot")
        if manifest["file"] != e["file"]:
            errors.append(f"{e['id']} file differs from the manifest")
        if bool(manifest["audio"]["loop"]) != expected_loop(e["id"]):
            errors.append(f"{e['id']} loop flag disagrees with the partition")
        if manifest["audio"]["loopEndSeconds"] != manifest["audio"]["durationSeconds"]:
            errors.append(f"{e['id']} loop end differs from duration")
        if manifest["audio"]["loopStartSeconds"] != 0:
            errors.append(f"{e['id']} loop start is not 0")
        if manifest["authorship"] != "ai-generated":
            errors.append(f"{e['id']} authorship is not ai-generated")
        if manifest["placeholder"]:
            errors.append(f"{e['id']} is still a placeholder")
        if manifest["tier"] == "T3":
            errors.append(f"{e['id']} is T3")
    if groups != EXPECTED_GROUP_COUNTS:
        errors.append(f"group counts {groups} != {EXPECTED_GROUP_COUNTS}")

    # --- per-file technical checks ---------------------------------------
    results = {}
    with tempfile.TemporaryDirectory(prefix="pw-m3-verify-") as tmp:
        for e in entries:
            cid = e["id"]
            group = group_of(cid)
            path = ASSET_FILES / e["file"]
            if not path.exists():
                errors.append(f"missing file for {cid}: {e['file']}")
                continue
            info = ffprobe_info(path)
            if info["codec"] != "vorbis":
                errors.append(f"{cid} codec is {info['codec']}, not vorbis")
            if info["sample_rate"] != 48000:
                errors.append(f"{cid} sample rate is {info['sample_rate']}")
            want_ch = 1 if group == "sfx" else 2
            if info["channels"] != want_ch:
                errors.append(f"{cid} has {info['channels']} channels, expected {want_ch}")
            if info["tags"]:
                errors.append(f"{cid} has container tags: {info['tags']}")
            if abs(info["duration"] - e["durationSeconds"]) > 0.002:
                errors.append(f"{cid} duration {info['duration']} != mapping {e['durationSeconds']}")
            lo, hi = duration_range(cid)
            if not (lo <= info["duration"] <= hi):
                errors.append(f"{cid} duration {info['duration']} outside {lo}..{hi}")
            loop_expected = expected_loop(cid)
            if bool(e["loop"]) != loop_expected:
                errors.append(f"{cid} mapping loop flag disagrees with the partition")
            if bool(e["loopStartSeconds"]) or e["loopEndSeconds"] != e["durationSeconds"]:
                errors.append(f"{cid} mapping loop points are not 0..duration")

            loudness, peak = ebur128(path)
            basis = "integrated"
            if info["duration"] < 0.4 or loudness <= -69.5:
                loudness, loops = proxy_loudness(
                    path, info["duration"], tmp, cid.split(":")[-1]
                )
                basis = f"PCM-loop proxy x{loops}"
            target = LOUDNESS_TARGET[group]
            if abs(loudness - target) > LOUDNESS_TOLERANCE_LU:
                errors.append(f"{cid} loudness {loudness:.2f} LUFS misses {target}")
            if peak > TRUE_PEAK_CEILING_DBTP:
                errors.append(f"{cid} true peak {peak:.2f} dBTP exceeds -1.0")

            sr, ch, arr = decode_wav(path, Path(tmp) / "decoded.wav")
            edge = edge_metrics(group, arr, ch, sr)
            if group == "music" and not edge["seam_ok"]:
                errors.append(f"{cid} loop seam check failed: {edge}")
            if group != "music" and not edge["edge_ok"]:
                errors.append(f"{cid} one-shot edge check failed: {edge}")
            results[cid] = {
                "group": group, "bytes": path.stat().st_size, "duration": info["duration"],
                "loudness": loudness, "peak": peak, "edge": edge, "basis": basis,
            }

    # --- size budgets -----------------------------------------------------
    new_bytes = sum(r["bytes"] for r in results.values())
    first_build_ids = set(pin["requiredSlotIds"])
    for key in pin["sliceCryFormKeys"]:
        first_build_ids.add(f"cry:{key}")
        first_build_ids.add(f"cry-fallback:{key}")
    first_build_files = set()
    full_files = set()
    for entry in audio_manifest["entries"] + cries_manifest["entries"]:
        if entry.get("audio") is None:
            continue
        full_files.add(entry["file"])
        if entry["id"] in first_build_ids:
            first_build_files.add(entry["file"])
    first_build_bytes = sum((ASSET_FILES / f).stat().st_size for f in first_build_files
                            if (ASSET_FILES / f).exists())
    full_bytes = sum((ASSET_FILES / f).stat().st_size for f in full_files
                     if (ASSET_FILES / f).exists())
    if first_build_bytes > FIRST_BUILD_AUDIO_BUDGET:
        errors.append("first-build audio exceeds the 20 MB budget: %d" % first_build_bytes)

    # --- report -----------------------------------------------------------
    by_group = {}
    for cid, r in results.items():
        by_group.setdefault(r["group"], []).append((cid, r))
    labels = {"music": "Music", "stingers": "Stingers", "sfx": "SFX"}
    lines = []
    lines.append("> Durable verification record for the M3 audio catalogue (#163). The generator, applier and verifier are tracked under `tools/audio/`; audio was not auditioned by ear.")
    lines.append("")
    lines.append("# M3 audio catalogue verification")
    lines.append("")
    lines.append("**Result: %s**" % ("PASS" if not errors else "FAIL"))
    lines.append("")
    lines.append("Generated by `tools/audio/verify_m3_audio.py` from `tools/audio/m3-audio-mapping.json` and the final OGG files. Audio cannot be auditioned by ear in this environment; this is a technical verification only.")
    lines.append("")
    lines.append("- Required ids verified: **%d** (19 music loops + 1 completion stinger + 24 SFX)" % len(results))
    lines.append("- Mapping SHA-256: `%s`" % sha256_file(MAPPING_PATH))
    lines.append("- Errors: **%d**; warnings: **%d**" % (len(errors), len(warnings)))
    lines.append("")
    lines.append("## Package summary")
    lines.append("")
    lines.append("| Group | Files | Bytes | MiB | Loudness target | Worst abs deviation | Max true peak |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|")
    for g in ("music", "stingers", "sfx"):
        rows = by_group.get(g, [])
        b = sum(r["bytes"] for _, r in rows)
        worst = max((abs(r["loudness"] - LOUDNESS_TARGET[g]) for _, r in rows), default=0.0)
        peak = max((r["peak"] for _, r in rows), default=-99.0)
        lines.append("| %s | %d/%d | %d | %.2f | %s LUFS | %.2f LU | %.2f dBTP |" % (
            labels[g], len(rows), EXPECTED_GROUP_COUNTS[g], b, b / 1048576.0,
            fmt(LOUDNESS_TARGET[g], 0), worst, peak))
    lines.append("| **M3 OGG total** | **%d** | **%d** | **%.2f** | — | — | — |" % (
        len(results), new_bytes, new_bytes / 1048576.0))
    lines.append("")
    lines.append("## Size budgets")
    lines.append("")
    lines.append("- M3 new OGG files: **%d bytes (%.2f MB; %.2f MiB)**." % (
        new_bytes, new_bytes / 1_000_000.0, new_bytes / 1048576.0))
    lines.append("- First-build audio package (frozen M1/M2 pin: 25 fixed cues + 86 slice form cry slots): **%d bytes (%.2f MB; %.2f MiB)** against the 20 MB ceiling (%s)." % (
        first_build_bytes, first_build_bytes / 1_000_000.0, first_build_bytes / 1048576.0,
        "PASS" if first_build_bytes <= FIRST_BUILD_AUDIO_BUDGET else "FAIL"))
    lines.append("- Full audio corpus (all `audio.json` + `cries.json` entries, M3 catalogue plus the current cry corpus): **%d bytes (%.2f MB; %.2f MiB)** reported by `size:check` as `full-audio`; no ceiling is set here (the full offline-media ceiling is an M4 measurement)." % (
        full_bytes, full_bytes / 1_000_000.0, full_bytes / 1048576.0))
    lines.append("")
    lines.append("## Verification checks")
    lines.append("")
    lines.append("| Check | Result |")
    lines.append("|---|---|")
    checks = [
        ("Mapping covers exactly the 44 expected M3 ids, no duplicates", set(ids) == EXPECTED_IDS and len(ids) == len(set(ids))),
        ("Manifest agrees on file, loop flag, loop points and duration", not any("manifest" in e or "loop" in e or "required slot" in e for e in errors)),
        ("Every file exists; Ogg Vorbis 48 kHz; expected channels; no tags", not any("codec" in e or "sample rate" in e or "channels" in e or "tags" in e or "missing file" in e for e in errors)),
        ("Duration inside the accepted range and matching the mapping", not any("duration" in e for e in errors)),
        ("Loudness targets (music/stingers -16, SFX -18 LUFS; +/-0.5 LU)", not any("loudness" in e for e in errors)),
        ("True peak <= -1.0 dBTP", not any("true peak" in e for e in errors)),
        ("Music loop seams continuous and non-silent", not any("seam" in e for e in errors)),
        ("Completion stinger and SFX edges click-free", not any("edge check" in e for e in errors)),
        ("First-build audio package <= 20 MB", first_build_bytes <= FIRST_BUILD_AUDIO_BUDGET),
        ("Authorship ai-generated; no placeholder; no T3", not any("authorship" in e or "placeholder" in e or "T3" in e for e in errors)),
    ]
    for label, ok in checks:
        lines.append("| %s | %s |" % (label, "PASS" if ok else "FAIL"))
    lines.append("")
    lines.append("## Loudness and loop method")
    lines.append("")
    lines.append("- Music and the completion stinger: ffmpeg `ebur128=peak=true` integrated loudness, target -16 LUFS, true peak <= -1 dBTP.")
    lines.append("- SFX: target -18 LUFS, true peak <= -1 dBTP. Cues shorter than 0.4 s use the accepted decoded-PCM loop proxy; the other SFX use the integrated measurement.")
    lines.append("- Loops are rendered as exactly bar-wrapped tracks (note tails wrap to the start) and measured as 0..duration loop points; the seam step is the amplitude discontinuity between the last and first decoded sample.")
    lines.append("- One-shots carry a 15 ms silent lead-in and a 20 ms silent tail (SFX), or a short fade (completion stinger); edge checks require the first 5 ms and the final 2 ms to be quiet.")
    lines.append("- Audio cannot be auditioned by ear; no listening test was performed.")
    lines.append("")
    lines.append("## Per-file measurements")
    for g in ("music", "stingers", "sfx"):
        rows = by_group.get(g, [])
        lines.append("")
        lines.append("### %s (%d files, target %s LUFS)" % (
            labels[g], len(rows), fmt(LOUDNESS_TARGET[g], 0)))
        if g == "music":
            lines.append("")
            lines.append("| id | file | duration (s) | Hz | ch | loudness (LUFS) | basis | true peak (dBTP) | bytes | status |")
            lines.append("|---|---|---:|---:|---:|---:|---|---:|---:|---|")
        else:
            lines.append("")
            lines.append("| id | file | duration (s) | Hz | ch | loudness (LUFS) | basis | true peak (dBTP) | bytes | status |")
            lines.append("|---|---|---:|---:|---:|---:|---|---:|---:|---|")
        for cid, r in rows:
            target = LOUDNESS_TARGET[g]
            ok = abs(r["loudness"] - target) <= LOUDNESS_TOLERANCE_LU and r["peak"] <= TRUE_PEAK_CEILING_DBTP
            lines.append("| `%s` | `%s` | %.3f | 48000 | %d | %.2f | %s | %.2f | %d | %s |" % (
                cid, next(e["file"] for e in entries if e["id"] == cid), r["duration"],
                1 if g == "sfx" else 2, r["loudness"], r["basis"], r["peak"], r["bytes"],
                "ok" if ok else "FAIL"))
    music_edges = [(cid, r["edge"]) for cid, r in results.items() if r["group"] == "music"]
    if music_edges:
        lines.append("")
        lines.append("### Music loop-seam checks")
        lines.append("")
        lines.append("| id | first 100 ms RMS (dBFS) | last 100 ms RMS (dBFS) | seam step (linear) | status |")
        lines.append("|---|---:|---:|---:|---|")
        for cid, e in music_edges:
            lines.append("| `%s` | %.2f | %.2f | %.5f | %s |" % (
                cid, e["rms_first100_db"], e["rms_last100_db"], e["seam_step"],
                "ok" if e["seam_ok"] else "FAIL"))
    lines.append("")
    lines.append("## What this report does and does not establish")
    lines.append("")
    lines.append("- It establishes the catalogue, file format, duration metadata, loudness/true-peak measurements, loop-seam/edge behavior, size reporting and mapping completeness.")
    lines.append("- It does not establish musical quality, subjective balance, or its own correctness as a listening test. Those remain for human audition.")
    lines.append("- Some cues are deliberately simple procedural compositions; they are original and deterministic, not commissioned or human-composed.")
    lines.append("")
    report = "\n".join(lines)
    if args.write_doc:
        REPORT_PATH.write_text(report, encoding="utf-8")
        print("wrote", REPORT_PATH)
    for err in errors:
        print("ERROR:", err, file=sys.stderr)
    for warn in warnings:
        print("WARN:", warn, file=sys.stderr)
    print("verified %d cues; errors=%d warnings=%d; M3 bytes=%d; first-build bytes=%d; full bytes=%d" % (
        len(results), len(errors), len(warnings), new_bytes, first_build_bytes, full_bytes))
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
