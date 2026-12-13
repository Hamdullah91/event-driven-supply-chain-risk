"""Targeted Phase 4K credential remediation. Run locally, never send passwords.

Requires explicit --rotate. Optional --generate creates a random password locally; otherwise use hidden input.
Only the local Neo4j user's authentication changes; no graph data writes.
"""
from __future__ import annotations

import argparse
from getpass import getpass, GetPassWarning
import warnings
import hashlib
from io import StringIO
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from uuid import uuid4

from dotenv import dotenv_values
from neo4j import GraphDatabase

ROOT = Path(__file__).resolve().parents[1]
SENSITIVE = re.compile(r"PASSWORD|API_KEY|ACCESS_TOKEN|SECRET|PRIVATE_KEY", re.I)
OLD_HEAD = "af20afb913460f88ab180e00742c21c2b1263b1d"
REFERENCE_GRAPH = "40c5806916c995ecbce0cc0c2c557e16035bb58b66d8d3fbd3b2f3946a4cb16f"


class LocalCheckError(RuntimeError):
    """Static, explicitly shareable diagnostic; never contains a secret."""


def normalize_parent_settings(conf):
    keys = ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD", "NEO4J_DATABASE")
    present = [k for k in keys if k in os.environ]
    conflicts = [k for k in present if os.environ[k] != (conf.get(k) or ("neo4j" if k == "NEO4J_DATABASE" else ""))]
    if conflicts:
        raise LocalCheckError("Parent Neo4j settings differ from root .env. Use a fresh terminal with no Neo4j overrides.")
    # Equivalent inherited settings are safe to normalize inside this Python
    # process only. Its later subprocesses must read the new .env after rotation.
    for key in present:
        os.environ.pop(key)
    return len(present)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def changed_dotenv(raw: bytes, new: str) -> bytes:
    # Restrict new credentials to a long URL-safe alphabet. No shell or
    # dotenv escaping/interpolation, and preserve all unrelated bytes.
    if not re.fullmatch(r"[A-Za-z0-9_-]{24,128}", new):
        raise LocalCheckError("Use 24–128 URL-safe random characters (letters, digits, underscore, hyphen).")
    pattern = rb"(?m)^((?:\xef\xbb\xbf)?[ \t]*(?:export[ \t]+)?NEO4J_PASSWORD[ \t]*=)[^\r\n]*"
    result, count = re.subn(pattern, lambda m: m[1] + b'"' + new.encode("ascii") + b'"', raw)
    if count != 1:
        raise LocalCheckError("Expected exactly one single-line NEO4J_PASSWORD in .env; no credential changed.")
    parsed = dotenv_values(stream=StringIO(result.decode("utf-8-sig")), interpolate=False)
    if parsed.get("NEO4J_PASSWORD") != new:
        raise LocalCheckError("Updated configuration did not parse as expected; no credential changed.")
    return result


def generate_password(old, probe):
    for _ in range(10):
        candidate = secrets.token_urlsafe(32)
        if candidate != old and not match_counts(probe, candidate):
            return candidate
    raise LocalCheckError("Could not generate a unique random password; no credential changed.")


def change_password(uri, user, old, new):
    with GraphDatabase.driver(uri, auth=(user, old)) as driver:
        driver.verify_connectivity()
        with driver.session(database="system") as session:
            session.run("ALTER CURRENT USER SET PASSWORD FROM $old TO $new", old=old, new=new).consume()


def verify(uri, user, value):
    with GraphDatabase.driver(uri, auth=(user, value)) as driver:
        driver.verify_connectivity()


def match_counts(folder, value):
    if not value:
        return 0
    return sum(p.read_bytes().count(value.encode("utf-8"))
               for p in folder.rglob("*")
               if p.is_file() and p.suffix.lower() in (".js", ".css", ".html", ".map"))


def digests(folder):
    return {p.relative_to(folder).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in folder.rglob("*") if p.is_file()}


def build(env, target):
    # npm.cmd is required by Windows. Output is not echoed: any unexpected
    # plugin debug logging stays out of the user's shareable evidence.
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise LocalCheckError("npm unavailable")
    cmd = [npm, "run", "build"]
    if target is not None:
        cmd += ["--", "--outDir", str(target)]
    r = subprocess.run(cmd, cwd=ROOT / "frontend", env=env,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if r.returncode:
        raise LocalCheckError("Production build failed; run npm run build locally to inspect nonsecret errors.")


def canary_environment(values):
    env = os.environ.copy()
    canaries = {}
    for key in values:
        if SENSITIVE.search(key):
            if key.startswith("VITE_") and values[key]:
                raise LocalCheckError("Sensitive VITE_ variable present; remove it from frontend config before continuing.")
            if not key.startswith("VITE_"):
                canaries[key] = "phase4k_canary_" + secrets.token_hex(24)
                env[key] = canaries[key]
    env.update(VITE_DATA_MODE="live", VITE_API_BASE_URL="", VITE_WS_BASE_URL="",
               VITE_DEV_BACKEND_TARGET="http://127.0.0.1:18000")
    return env, canaries


def secret_settings():
    root_env = ROOT / ".env"
    if not root_env.is_file() or git("ls-files", "--", ".env"):
        raise LocalCheckError("Expected an existing ignored local .env, not a tracked credential file.")
    if subprocess.run(["git", "check-ignore", "-q", ".env"], cwd=ROOT).returncode:
        raise LocalCheckError(".env is not ignored")
    conf = dotenv_values(root_env, encoding="utf-8-sig")
    values = dict(os.environ)
    values.update({k: v for k, v in conf.items() if v is not None})
    for p in (ROOT/"frontend").glob(".env*"):
        if p.name in (".env", ".env.local", ".env.production", ".env.production.local"):
            for k, v in dotenv_values(p).items():
                if v and SENSITIVE.search(k):
                    raise LocalCheckError("Frontend environment contains a sensitive variable; remove it locally first.")
    for k in ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD"):
        if not conf.get(k):
            raise LocalCheckError("Missing required Neo4j setting in root .env")
    uri = conf["NEO4J_URI"]
    address = urlsplit(uri)
    if address.hostname not in ("127.0.0.1", "localhost", "::1") or address.scheme not in ("bolt", "neo4j", "bolt+s", "neo4j+s", "bolt+ssc", "neo4j+ssc"):
        raise LocalCheckError("Refusing to change credentials on a non-loopback database.")
    normalized = normalize_parent_settings(conf)
    print("Preflight: local ignored configuration verified; equivalent inherited settings normalized:", normalized)
    return root_env, conf, values


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rotate", action="store_true", required=True)
    parser.add_argument("--generate", action="store_true", help="Generate a random password locally and save it only in the ignored .env.")
    args = parser.parse_args()
    if git("branch", "--show-current") != "feat/frontend-phase4" or git("status", "--porcelain"):
        raise LocalCheckError("Use the clean Phase 4 feature branch.")
    print("Preflight: checking branch, local configuration and production assets.")
    root_env, conf, values = secret_settings()
    old = conf["NEO4J_PASSWORD"]
    uri, user = conf["NEO4J_URI"], conf["NEO4J_USERNAME"]
    dist = ROOT/"frontend"/"dist"
    if not (dist/"index.html").is_file():
        raise LocalCheckError("Original production build is missing.")
    verify(uri, user, old)
    print("Preflight: existing local Neo4j authentication verified.")
    raw = root_env.read_bytes()
    env, canaries = canary_environment(values)
    report = {"original_acceptance_sha": OLD_HEAD, "diagnostic_sha": git("rev-parse", "HEAD"),
              "original_dist_old_value_matches": match_counts(dist, old),
              "status": "FAIL_OR_BLOCKED"}
    output = Path(tempfile.gettempdir()) / ("phase4k-security-" + uuid4().hex)
    output.mkdir()
    report_path = output/"phase4k-security.json"
    print("Evidence directory:", output)
    try:
        # Prove the connection is the accepted research graph before altering
        # the account. A loopback address alone is not sufficient identity.
        print("Preflight: verifying accepted research graph fingerprint.")
        before_dir = output/"graph-before"
        before = subprocess.run([sys.executable, "-m", "scripts.evaluate_phase4k", "--live", "--output", str(before_dir)],
                                cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if before.returncode:
            raise LocalCheckError("Read-only research graph audit failed; no credential changed.")
        before_hash = json.loads((before_dir/"graph-evaluation.json").read_text())["graph_sha256"]
        report["before_graph_sha256"] = before_hash
        if before_hash != REFERENCE_GRAPH:
            raise LocalCheckError("Research graph differs from the accepted fingerprint; no credential changed.")
        print("Building an independent production probe with nonsecret canaries...")
        probe = output/"probe-dist"
        build(env, probe)
        report["canary_count"] = len(canaries)
        report["canary_matches"] = sum(match_counts(probe, value) for value in canaries.values())
        report["probe_old_value_matches"] = match_counts(probe, old)
        report["original_and_probe_asset_digests_equal"] = digests(dist) == digests(probe)
        if report["canary_matches"]:
            raise LocalCheckError("Canary leaked into production assets; do not rotate or deploy until source is fixed.")
        print("Canary matches:", report["canary_matches"])
        print("Original and independent build identical:", report["original_and_probe_asset_digests_equal"])
        if args.generate:
            new = generate_password(old, probe)
            report["password_input_mode"] = "locally_generated"
            print("Generated a strong random credential locally. It will be saved only in the ignored .env.")
        else:
            print("The old credential will be invalidated. Save your NEW password privately.")
            with warnings.catch_warnings():
                warnings.simplefilter("error", GetPassWarning)
                new = getpass("New random Neo4j password (24+ URL-safe characters, hidden): ")
                confirmation = getpass("Confirm new password (hidden): ")
            if new != confirmation:
                raise LocalCheckError("Password entries did not match; no credential changed.")
            if new == old:
                raise LocalCheckError("New password equals the existing password; no credential changed.")
            report["password_input_mode"] = "hidden_manual"
        updated = changed_dotenv(raw, new)
        if match_counts(probe, new):
            raise LocalCheckError("New password matches public build text; no credential changed.")
        # Stage in the ignored .env namespace, and atomically replace .env
        # after changing the authenticated user's password. Never log values.
        staged = ROOT/(".env.phase4k-" + uuid4().hex)
        if subprocess.run(["git", "check-ignore", "-q", staged.name], cwd=ROOT).returncode:
            # .env.* may not be ignored; use .git directory for temporary
            # staging on the same volume rather than an untracked secret.
            staged = Path(git("rev-parse", "--absolute-git-dir")) / ("phase4k-credential-" + uuid4().hex)
        staged.write_bytes(updated)
        changed = False
        installed = False
        preserve_staged = False
        try:
            change_password(uri, user, old, new)
            changed = True
            verify(uri, user, new)
            os.replace(staged, root_env)
            installed = True
        except Exception:
            if changed and not installed:
                try:
                    change_password(uri, user, new, old)
                    verify(uri, user, old)
                    print("Credential change rolled back; original .env retained.")
                except Exception:
                    preserve_staged = True
                    print("Rollback could not be confirmed. Recovery configuration retained locally at:", staged)
                    print("Do not share this file. Do not rerun rotation until the local configuration is recovered.")
            raise
        finally:
            if not preserve_staged:
                staged.unlink(missing_ok=True)
        report["credential_rotated"] = True
        report["new_authentication_verified"] = True
        # A clean new session must reject the previous credential.
        from neo4j.exceptions import AuthError
        try:
            verify(uri, user, old)
        except AuthError:
            report["old_authentication_rejected"] = True
        else:
            raise LocalCheckError("Old credential unexpectedly still authenticates")
        print("Credential rotated; local .env updated and old credential rejected.")
        print("Restart existing application processes with the new .env; clear stale parent-shell Neo4j overrides.")
        # Build deployable assets with no real credentials in process env.
        build(env, None)
        report["final_matches_for_canaries"] = sum(match_counts(dist, value) for value in canaries.values())
        if report["final_matches_for_canaries"]:
            raise LocalCheckError("Final build contains canary values")
        audit_path = output/"build-audit.json"
        audit = subprocess.run([sys.executable, str(ROOT/"scripts"/"audit_phase4k_build.py"), str(audit_path)], cwd=ROOT)
        report["build_audit_exit_code"] = audit.returncode
        graph_out = output/"graph"
        graph = subprocess.run([sys.executable, "-m", "scripts.evaluate_phase4k", "--live", "--output", str(graph_out)], cwd=ROOT)
        report["graph_audit_exit_code"] = graph.returncode
        if not graph.returncode:
            fingerprint = json.loads((graph_out/"graph-evaluation.json").read_text())["graph_sha256"]
            report["graph_sha256"] = fingerprint
            report["reference_graph_unchanged"] = fingerprint == REFERENCE_GRAPH
        report["clean_tree"] = not git("status", "--porcelain")
        if audit.returncode or graph.returncode or not report.get("reference_graph_unchanged") or not report["clean_tree"]:
            raise LocalCheckError("One or more targeted security checks failed")
        report["status"] = "PASS"
    except Exception as exc:
        # Errors from driver may include query context; do not emit messages.
        report["error_type"] = type(exc).__name__
        print("Targeted check blocked:", str(exc) if isinstance(exc, LocalCheckError) else type(exc).__name__)
    finally:
        report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        shutil.rmtree(output/"probe-dist", ignore_errors=True)
        print("PHASE4K_SECURITY=" + json.dumps(report))
        print("Report:", report_path)
    if report["status"] != "PASS":
        raise SystemExit(1)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Do not print driver exceptions or configuration values.
        print("Preflight blocked:", str(exc) if isinstance(exc, LocalCheckError) else type(exc).__name__)
        raise SystemExit(1) from None
