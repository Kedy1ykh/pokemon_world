#!/usr/bin/env python3
"""Vendor the full TPC cry corpus from the pinned PokeAPI/cries commit (#164).

Reads the tracked form crosswalk, resolves every canonical form to its
PokeAPI cry file, and downloads only the OGG files that are missing from
``content/assets/files/audio/cries/``:

    content/assets/files/audio/cries/<pokeapiId>.ogg
    tools/audio/m3-tpc-cry-mapping.json

The commit is pinned to ``b3a9044bb839b5e3152aaa536c7b463a0fcf0140``. The one
canonical form without a PokeAPI form id, ``cherrim-sunshine``, intentionally
reuses the species-default cry ``cherrim`` / ``421.ogg`` (#21); the manifest
records that modification. Five pinned upstream payloads are MP3 audio under
``.ogg`` paths; they are transcoded to true Ogg Vorbis with ffmpeg/libvorbis
and the mapping records ``transcodedFrom: "mp3"``. Existing Ogg files are
never overwritten, so the 86 slice cries stay byte-identical.

This is an explicit network authoring step and is never loaded by runtime code
or by the pnpm gate. Pass ``--verify-only`` to check the local pack and mapping
without touching the network.

Run:

    python3 tools/audio/vendor_tpc_cries.py
    python3 tools/audio/vendor_tpc_cries.py --verify-only

Needs Python 3.10+, network access for the first run, and ffmpeg/ffprobe on
PATH (override with --ffmpeg/--ffprobe).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT_CRY_DIR = ROOT / "content" / "assets" / "files" / "audio" / "cries"
CROSSWALK_PATH = ROOT / "content" / "pokemon" / "crosswalk" / "forms.json"
MAPPING_PATH = HERE / "m3-tpc-cry-mapping.json"

COMMIT = "b3a9044bb839b5e3152aaa536c7b463a0fcf0140"
RAW_BASE = (
    f"https://raw.githubusercontent.com/PokeAPI/cries/{COMMIT}"
    "/cries/pokemon/latest"
)

# Forms without a PokeAPI form id use their species-default cry (#21).
SPECIES_DEFAULT_OVERRIDES = {"cherrim-sunshine": "cherrim"}

FFPROBE = os.environ.get("FFPROBE", "/usr/bin/ffprobe")
FFMPEG = os.environ.get("FFMPEG", "/usr/bin/ffmpeg")

# The pinned upstream tree serves these PokeAPI ids as MP3 under .ogg paths.
TRANSCODED_UPSTREAM_MP3_IDS = {25, 808, 809, 10123, 10272}


def load_crosswalk() -> dict:
    data = json.loads(CROSSWALK_PATH.read_text(encoding="utf-8"))
    records = data.get("records", {})
    if len(records) != 1143:
        raise SystemExit(f"expected 1143 crosswalk forms, found {len(records)}")
    return records


def resolve_targets(crosswalk: dict) -> dict:
    """Map every canonical form key to its PokeAPI id, file and shared flag."""
    targets = {}
    for form_key in sorted(crosswalk):
        record = crosswalk[form_key]
        pokeapi = record.get("pokeapi")
        shared = False
        if pokeapi is None:
            source_key = SPECIES_DEFAULT_OVERRIDES.get(form_key)
            if source_key is None or source_key not in crosswalk:
                raise SystemExit(
                    f"form {form_key} has no PokeAPI id and no species default"
                )
            pokeapi = crosswalk[source_key].get("pokeapi")
            if pokeapi is None:
                raise SystemExit(f"species default {source_key} has no PokeAPI id")
            shared = True
        targets[form_key] = {
            "pokeapiId": int(pokeapi["id"]),
            "identifier": pokeapi.get("identifier"),
            "file": f"audio/cries/{int(pokeapi['id'])}.ogg",
            "sharedSpeciesDefault": shared,
        }
    return targets


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def ffprobe_audio(path: Path) -> dict:
    cmd = [
        FFPROBE, "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_name,sample_rate,channels,duration:format=duration",
        "-of", "json", str(path),
    ]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed for {path}\n{result.stderr}")
    data = json.loads(result.stdout)
    stream = data["streams"][0]
    duration = stream.get("duration") or data.get("format", {}).get("duration")
    return {
        "codec": stream.get("codec_name"),
        "sample_rate": int(stream.get("sample_rate", 0)),
        "channels": int(stream.get("channels", 0)),
        "duration": float(duration),
    }


def fetch_one(pokeapi_id: int) -> dict:
    path = OUT_CRY_DIR / f"{pokeapi_id}.ogg"
    if path.exists():
        return {"pokeapiId": pokeapi_id, "skipped": True}
    url = f"{RAW_BASE}/{pokeapi_id}.ogg"
    last_error = None
    for attempt in range(1, 5):
        try:
            with urllib.request.urlopen(url, timeout=45) as response:
                bytes_ = response.read()
            if not is_ogg(bytes_) and not is_mp3(bytes_):
                raise RuntimeError(f"not an Ogg or MP3 file: {url}")
            tmp = path.with_suffix(".ogg.tmp")
            tmp.write_bytes(bytes_)
            if is_mp3(bytes_):
                transcode_mp3_to_ogg(tmp, path)
                tmp.unlink(missing_ok=True)
            else:
                tmp.replace(path)
            return {
                "pokeapiId": pokeapi_id,
                "skipped": False,
                "bytes": len(bytes_),
                "transcoded": is_mp3(bytes_),
            }
        except Exception as exc:  # retry transient network failures
            last_error = exc
            time.sleep(0.5 * attempt)
    raise RuntimeError(f"failed to fetch {url}: {last_error}")


def is_ogg(bytes_: bytes) -> bool:
    return bytes_[:4] == b"OggS"


def is_mp3(bytes_: bytes) -> bool:
    """ID3 tag or an MPEG frame-sync header.

    A handful of pinned PokeAPI/cries files are MP3 payloads under a .ogg
    path; they are transcoded to Ogg Vorbis by ``transcode_mp3_to_ogg``.
    """
    if bytes_[:3] == b"ID3":
        return True
    return len(bytes_) >= 2 and bytes_[0] == 0xFF and (bytes_[1] & 0xE0) == 0xE0


def transcode_mp3_to_ogg(src: Path, dst: Path) -> None:
    """Transcode one local MP3 payload to a true Ogg Vorbis file."""
    tmp = dst.with_name(dst.name + ".transcode.ogg")
    cmd = [
        FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
        "-map_metadata", "-1", "-c:a", "libvorbis", "-q:a", "6",
        "-fflags", "+bitexact", "-flags:a", "+bitexact", str(tmp),
    ]
    result = subprocess.run(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True
    )
    if result.returncode != 0:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"ffmpeg transcode failed for {src}\n{result.stderr}")
    if not is_ogg(tmp.read_bytes()[:4]):
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"transcode did not produce Ogg Vorbis: {dst}")
    tmp.replace(dst)


def transcode_existing_mp3(targets: dict) -> list[int]:
    """Transcode any existing MP3 payload at its .ogg path into true Ogg."""
    transcoded = []
    for pokeapi_id in sorted(
        {target["pokeapiId"] for target in targets.values()}
    ):
        path = OUT_CRY_DIR / f"{pokeapi_id}.ogg"
        if not path.exists():
            continue
        with path.open("rb") as handle:
            head = handle.read(4)
        if is_mp3(head):
            transcode_mp3_to_ogg(path, path)
            transcoded.append(pokeapi_id)
    return transcoded


def format_for_codec(codec: str) -> str:
    if codec == "vorbis":
        return "ogg"
    raise RuntimeError(f"unsupported TPC cry codec: {codec}")


def mapping_entry(form_key: str, target: dict) -> dict:
    path = OUT_CRY_DIR / f"{target['pokeapiId']}.ogg"
    info = ffprobe_audio(path)
    duration = round(info["duration"], 3)
    return {
        "id": f"cry:{form_key}",
        "formKey": form_key,
        "pokeapiId": target["pokeapiId"],
        "file": target["file"],
        "format": format_for_codec(info["codec"]),
        "upstreamPath": f"cries/pokemon/latest/{target['pokeapiId']}.ogg",
        "durationSeconds": duration,
        "sampleRate": info["sample_rate"],
        "channels": info["channels"],
        "sha256": sha256_file(path),
        **(
            {"transcodedFrom": "mp3"}
            if target["pokeapiId"] in TRANSCODED_UPSTREAM_MP3_IDS
            else {}
        ),
        **({"sharedSpeciesDefault": True} if target["sharedSpeciesDefault"] else {}),
    }


def write_mapping(targets: dict) -> dict:
    entries = [mapping_entry(key, targets[key]) for key in sorted(targets)]
    files = {entry["file"] for entry in entries}
    mapping = {
        "source": "PokeAPI/cries",
        "commit": COMMIT,
        "uniqueFiles": len(files),
        "entries": entries,
    }
    MAPPING_PATH.write_text(
        json.dumps(mapping, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return mapping


def verify(targets: dict) -> int:
    if not MAPPING_PATH.exists():
        print(f"mapping missing: {MAPPING_PATH}")
        return 1
    mapping = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    by_id = {entry["id"]: entry for entry in mapping.get("entries", [])}
    errors = []
    for form_key in sorted(targets):
        target = targets[form_key]
        path = OUT_CRY_DIR / f"{target['pokeapiId']}.ogg"
        entry = by_id.get(f"cry:{form_key}")
        if not path.exists():
            errors.append(f"missing file: {path}")
            continue
        if entry is None:
            errors.append(f"missing mapping entry: cry:{form_key}")
            continue
        info = ffprobe_audio(path)
        if round(info["duration"], 3) != entry["durationSeconds"]:
            errors.append(f"duration mismatch for {form_key}")
        if info["codec"] != "vorbis" or entry["format"] != "ogg":
            errors.append(f"format mismatch for {form_key}: {info['codec']}")
        if target["pokeapiId"] in TRANSCODED_UPSTREAM_MP3_IDS:
            if entry.get("transcodedFrom") != "mp3":
                errors.append(f"missing transcodedFrom note for {form_key}")
        elif entry.get("transcodedFrom") is not None:
            errors.append(f"unexpected transcodedFrom note for {form_key}")
        if sha256_file(path) != entry["sha256"]:
            errors.append(f"digest mismatch for {form_key}")
        if entry["file"] != target["file"]:
            errors.append(f"file mismatch for {form_key}")
    if mapping.get("commit") != COMMIT:
        errors.append("mapping commit is not the pinned commit")
    if len(by_id) != len(targets):
        errors.append(f"mapping covers {len(by_id)} ids, expected {len(targets)}")
    unique_files = {
        OUT_CRY_DIR / f"{target['pokeapiId']}.ogg" for target in targets.values()
    }
    if len(unique_files) != 1142:
        errors.append(f"expected 1142 unique TPC files, got {len(unique_files)}")
    for error in errors:
        print(error)
    print(f"verified {len(targets)} primary cries: {len(errors)} error(s)")
    return 1 if errors else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Vendor the pinned PokeAPI/cries corpus (#164)"
    )
    parser.add_argument("--jobs", type=int, default=16)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args(argv)

    crosswalk = load_crosswalk()
    targets = resolve_targets(crosswalk)
    if args.verify_only:
        return verify(targets)

    OUT_CRY_DIR.mkdir(parents=True, exist_ok=True)
    missing = sorted(
        {
            target["pokeapiId"]
            for target in targets.values()
            if not (OUT_CRY_DIR / f"{target['pokeapiId']}.ogg").exists()
        }
    )
    print(f"missing TPC cries: {len(missing)}", flush=True)
    failures = []
    with ThreadPoolExecutor(max_workers=max(1, args.jobs)) as pool:
        futures = [pool.submit(fetch_one, pokeapi_id) for pokeapi_id in missing]
        for index, future in enumerate(as_completed(futures), 1):
            try:
                result = future.result()
                if index % 100 == 0 or index == len(futures):
                    print(
                        f"fetched {index}/{len(futures)} "
                        f"(last {result['pokeapiId']})",
                        flush=True,
                    )
            except Exception as exc:
                failures.append(str(exc))
    if failures:
        for failure in failures:
            print(failure, file=sys.stderr)
        return 1
    transcoded = transcode_existing_mp3(targets)
    if transcoded:
        print(
            f"transcoded {len(transcoded)} upstream MP3 payloads to Ogg Vorbis",
            flush=True,
        )
    mapping = write_mapping(targets)
    print(
        f"wrote {len(mapping['entries'])} mapping entries "
        f"({mapping['uniqueFiles']} unique files) -> {MAPPING_PATH}",
        flush=True,
    )
    return verify(targets)


if __name__ == "__main__":
    raise SystemExit(main())
