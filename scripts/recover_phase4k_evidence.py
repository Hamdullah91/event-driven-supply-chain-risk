"""Recover an existing Phase 4K evidence folder; never rerun browser or DB tests."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from uuid import uuid4
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]


def read_manifest(folder: Path) -> dict:
    return json.loads((folder / "phase4k-manifest.json").read_text(encoding="utf-8-sig"))


def find_evidence(temp: Path, sha: str) -> Path:
    matches = []
    for folder in temp.glob(f"phase4k-{sha[:7]}-*"):
        if not folder.is_dir():
            continue
        try:
            manifest = read_manifest(folder)
        except (OSError, ValueError):
            continue
        if manifest.get("sha") == sha and manifest.get("endSha") == sha:
            matches.append(folder)
    if not matches:
        raise FileNotFoundError("No completed evidence manifest for the requested SHA in TEMP.")
    return max(matches, key=lambda folder: (folder / "phase4k-manifest.json").stat().st_mtime_ns)


def create_archive(folder: Path, destination: Path) -> Path:
    manifest = read_manifest(folder)
    sha = manifest["sha"]
    if not isinstance(sha, str) or len(sha) != 40 or any(c not in "0123456789abcdef" for c in sha):
        raise ValueError("Malformed manifest SHA")
    name = f"phase4k-{sha[:7]}-evidence-{uuid4().hex[:12]}.zip"
    destination.mkdir(parents=True, exist_ok=True)
    archive = destination / name
    # Keep raw browser traces, if any, local: they can include HTTP bodies and
    # bundled assets. Never include raw env files, model weights or JS assets.
    allowed = {".json", ".jsonl", ".png", ".txt", ".md", ".log", ".csv"}
    files = sorted(p for p in folder.rglob("*") if p.is_file()
                   and not p.is_symlink() and p.suffix.lower() in allowed
                   and not any(part.startswith(".env") for part in p.relative_to(folder).parts))
    try:
        with ZipFile(archive, "x", compression=ZIP_DEFLATED, compresslevel=6) as z:
            for path in files:
                z.write(path, path.relative_to(folder).as_posix())
        with ZipFile(archive) as z:
            if z.testzip() is not None or "phase4k-manifest.json" not in z.namelist():
                raise RuntimeError("Archive integrity verification failed")
    except Exception:
        # Unique name created by this invocation only. Preserve all source files.
        try:
            archive.unlink(missing_ok=True)
        except OSError:
            pass
        raise
    return archive


def main() -> None:
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--sha")
    group.add_argument("--folder", type=Path)
    parser.add_argument("--destination", type=Path)
    parser.add_argument("--diagnose-build", action="store_true")
    args = parser.parse_args()
    temp = Path(tempfile.gettempdir())
    folder = args.folder or find_evidence(temp, args.sha)
    manifest = read_manifest(folder)
    print("Recovered evidence directory:", folder)
    print("Original manifest SHA:", manifest["sha"])
    if args.diagnose_build:
        # Preserve original failure and manifest. This is a follow-up scan of
        # the existing local dist, not a rebuild or a new acceptance result.
        report = folder / "build-audit-followup.json"
        result = subprocess.run([sys.executable, str(ROOT / "scripts" / "audit_phase4k_build.py"), str(report)], cwd=ROOT)
        (folder / "recovery-metadata.json").write_text(json.dumps({
            "original_sha": manifest["sha"],
            "diagnostic_code_sha": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
            "existing_dist_scan_exit_code": result.returncode,
            "note": "Original evidence preserved; follow-up scan of existing dist, no rebuild or DB access."
        }, indent=2), encoding="utf-8")
    destination = args.destination or Path.home() / "Desktop"
    try:
        archive = create_archive(folder, destination)
    except OSError:
        print("Desktop archive unavailable; using unique TEMP archive.")
        archive = create_archive(folder, temp)
    print("Evidence:", archive)
    print(json.dumps(manifest["steps"], indent=2))


if __name__ == "__main__":
    main()
