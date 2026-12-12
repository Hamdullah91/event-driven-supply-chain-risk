import pytest

from scripts.finalize_phase4k_security import changed_dotenv, canary_environment, match_counts


def test_rotate_preserves_unrelated_env_bytes():
    raw = b"NEO4J_USERNAME=neo4j\r\nNEO4J_PASSWORD=old\r\nOTHER=unchanged\r\n"
    new = "A" * 30
    assert changed_dotenv(raw, new) == raw.replace(b"=old", b'="' + new.encode() + b'"')
    with pytest.raises(ValueError):
        changed_dotenv(raw, "short")
    with pytest.raises(ValueError):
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
