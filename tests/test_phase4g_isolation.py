from pathlib import Path

import pytest

from scripts.phase4g_controlled_runtime import guard


@pytest.fixture
def fixture_env(monkeypatch, tmp_path):
    directory = tmp_path / "control"
    directory.mkdir()
    for key,value in {
        "PHASE4G_ISOLATED":"1", "NEO4J_URI":"bolt://127.0.0.1:17687",
        "NEO4J_USERNAME":"neo4j", "NEO4J_PASSWORD":"phase4g-disposable-only",
        "NEO4J_DATABASE":"neo4j", "NEWS_POLLER_ENABLED":"false",
        "PHASE4G_CONTROL_DIR":str(directory),
    }.items():
        monkeypatch.setenv(key,value)
    return directory


def test_guard_requires_exact_disposable_configuration(fixture_env):
    assert guard() == fixture_env


@pytest.mark.parametrize("key,value", [
    ("PHASE4G_ISOLATED","0"),
    ("NEO4J_URI","bolt://127.0.0.1:7687"),
    ("NEO4J_URI","bolt://remote:17687"),
    ("NEO4J_PASSWORD","production"),
    ("NEO4J_DATABASE","research"),
    ("NEWS_POLLER_ENABLED","true"),
])
def test_guard_refuses_unsafe_configuration(fixture_env, monkeypatch, key, value):
    monkeypatch.setenv(key,value)
    with pytest.raises(RuntimeError,match="dedicated fixture"):
        guard()


def test_guard_refuses_preexisting_control_files(fixture_env):
    (fixture_env/"ready.json").write_text("old",encoding="utf8")
    with pytest.raises(RuntimeError,match="new, empty"):
        guard()
