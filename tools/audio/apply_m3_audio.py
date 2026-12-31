#!/usr/bin/env python3
"""Apply the tracked M3 audio mapping to the authored audio manifest (#163).

Reads tools/audio/m3-audio-mapping.json (written by generate_m3_audio.py) and
upserts each cue into content/assets/manifest/audio.json with its provenance,
AI-authorship disclosure, fallback chain, loop/one-shot metadata, and declares
every new cue in requiredSlots.  Deterministic and idempotent; it never touches
the M1 first-build entries' fields or the cry manifests (#164).
"""
from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
AUDIO_MANIFEST = ROOT / "content" / "assets" / "manifest" / "audio.json"
MAPPING = HERE / "m3-audio-mapping.json"
ISSUE_URL = "https://github.com/Kedy1ykh/pokemon_world/issues/163"
LICENSE_URL = "https://creativecommons.org/publicdomain/zero/1.0/"


def entry_for(mapped: dict) -> dict:
    loop = bool(mapped["loop"])
    return {
        "id": mapped["id"],
        "tier": "T0",
        "placeholder": False,
        "authorship": "ai-generated",
        "source": mapped["source"],
        "author": "DeepSeek Harness (deepseek-flash)",
        "license": "CC0-1.0",
        "licenseUrl": LICENSE_URL,
        "url": ISSUE_URL,
        "modifications": ["AI-generated original; no third-party audio"],
        "format": mapped["format"],
        "file": mapped["file"],
        "fallback": [
            "placeholder:audio-loop" if loop else "placeholder:audio-one-shot"
        ],
        "audio": {
            "durationSeconds": mapped["durationSeconds"],
            "loop": loop,
            "loopStartSeconds": mapped["loopStartSeconds"],
            "loopEndSeconds": mapped["loopEndSeconds"],
        },
    }


def main() -> int:
    manifest = json.loads(AUDIO_MANIFEST.read_text(encoding="utf-8"))
    mapping = json.loads(MAPPING.read_text(encoding="utf-8"))
    new_ids = {entry["id"] for entry in mapping["entries"]}

    by_id = {entry["id"]: entry for entry in manifest["entries"]}
    for mapped in mapping["entries"]:
        by_id[mapped["id"]] = entry_for(mapped)
    manifest["entries"] = [by_id[key] for key in sorted(by_id)]

    retained = [slot for slot in manifest["requiredSlots"] if slot not in new_ids]
    retained.extend(entry["id"] for entry in mapping["entries"])
    manifest["requiredSlots"] = retained

    AUDIO_MANIFEST.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(
        f"audio.json: {len(manifest['entries'])} entries, "
        f"{len(manifest['requiredSlots'])} required slots "
        f"({len(mapping['entries'])} M3 cues applied)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
