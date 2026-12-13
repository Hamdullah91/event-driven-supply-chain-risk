import pytest

from scripts.finalize_phase4k_security import LocalCheckError, changed_dotenv, canary_environment, match_counts, generate_password


def test_rotate_preserves_unrelated_env_bytes():
    raw = b"NEO4J_USERNAME=neo4j\r\nNEO4J_PASSWORD=old\r\nOTHER=unchanged\r\n"
    new = "A" * 30
    assert changed_dotenv(raw, new) == raw.replace(b"=old", b'="' + new.encode() + b'"')
    with pytest.raises(LocalCheckError):
        changed_dotenv(raw, "short")
    with pytest.raises(LocalCheckError):
        changed_dotenv(raw + b"NEO4J_PASSWORD=duplicate\n", new)


def test_canaries_replace_real_values_and_public_secrets_rejected(tmp_path):
    env, canaries = canary_environment({"NEO4J_PASSWORD": "fake-old", "LLM_API_KEY": "fake-key"})
    assert env["NEO4J_PASSWORD"] == canaries["NEO4J_PASSWORD"]
    assert env["NEO4J_PASSWORD"] != "fake-old"
    assert env["VITE_DATA_MODE"] == "live"
    (tmp_path / "public.js").write_text(canaries["NEO4J_PASSWORD"] * 2)
    assert match_counts(tmp_path, canaries["NEO4J_PASSWORD"]) == 2
    with pytest.raises(RuntimeError):
        canary_environment({"VITE_API_KEY": "fake"})


def test_equivalent_parent_neo4j_settings_are_normalized(monkeypatch):
    import os
    from scripts.finalize_phase4k_security import normalize_parent_settings
    conf = {"NEO4J_URI": "bolt://localhost:7687", "NEO4J_USERNAME": "neo4j", "NEO4J_PASSWORD": "fake"}
    for key, value in conf.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("NEO4J_DATABASE", raising=False)
    assert normalize_parent_settings(conf) == 3
    assert all(key not in os.environ for key in conf)


def test_conflicting_parent_settings_fail_without_mutation(monkeypatch):
    import os
    from scripts.finalize_phase4k_security import LocalCheckError, normalize_parent_settings
    monkeypatch.setenv("NEO4J_URI", "bolt://localhost:7687")
    monkeypatch.setenv("NEO4J_PASSWORD", "fake-conflict")
    monkeypatch.delenv("NEO4J_USERNAME", raising=False)
    monkeypatch.delenv("NEO4J_DATABASE", raising=False)
    with pytest.raises(LocalCheckError, match="differ from root"):
        normalize_parent_settings({"NEO4J_URI": "bolt://localhost:7687", "NEO4J_PASSWORD": "fake-other"})
    assert os.environ["NEO4J_URI"] == "bolt://localhost:7687"
    assert os.environ["NEO4J_PASSWORD"] == "fake-conflict"


def test_generated_password_is_valid_and_not_printed_or_reused(tmp_path, monkeypatch):
    import re
    import scripts.finalize_phase4k_security as module
    public = "A" * 43
    old = "B" * 43
    fresh = "C" * 43
    (tmp_path / "public.js").write_text(public)
    candidates = iter([old, public, fresh])
    monkeypatch.setattr(module.secrets, "token_urlsafe", lambda _: next(candidates))
    new = generate_password(old, tmp_path)
    assert new == fresh and re.fullmatch(r"[A-Za-z0-9_-]{24,128}", new)


def test_password_update_supports_windows_utf8_bom_and_rejects_missing_key():
    new = "A" * 30
    raw = b"\xef\xbb\xbfNEO4J_PASSWORD=old\r\nOTHER=unchanged\r\n"
    assert changed_dotenv(raw, new) == raw.replace(b"=old", b'="' + new.encode() + b'"')
    with pytest.raises(LocalCheckError, match="exactly one"):
        changed_dotenv(b"OTHER=unchanged\n", new)
