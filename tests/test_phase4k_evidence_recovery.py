import json
from zipfile import ZipFile

from scripts.recover_phase4k_evidence import create_archive, find_evidence

SHA = "a" * 40


def test_recovers_unique_archives_without_overwriting_or_losing_manifest(tmp_path):
    folder = tmp_path / "phase4k-aaaaaaa-original"
    folder.mkdir()
    manifest = {"sha": SHA, "endSha": SHA, "steps": {"build-boundary": {"status": "FAIL"}}}
    (folder / "phase4k-manifest.json").write_text(json.dumps(manifest), encoding="utf-8-sig")
    (folder / "build-audit.json").write_text("{}", encoding="utf-8")
    (folder / ".last-run.json").write_text("{}", encoding="utf-8")
    (folder / ".env").write_text("fake test value", encoding="utf-8")
    (folder / "trace.zip").write_bytes(b"not included")
    (folder / "bundle.js").write_text("not included", encoding="utf-8")
    assert find_evidence(tmp_path, SHA) == folder
    destination = tmp_path / "desktop"
    a = create_archive(folder, destination)
    b = create_archive(folder, destination)
    assert a != b and a.is_file() and b.is_file()
    with ZipFile(b) as z:
        assert z.testzip() is None
        assert set(z.namelist()) == {"phase4k-manifest.json", "build-audit.json", ".last-run.json"}
        assert json.loads(z.read("phase4k-manifest.json").decode("utf-8-sig")) == manifest
    assert (folder / ".env").is_file()
