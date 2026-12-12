"""Audit final production assets without printing any secret values."""
from pathlib import Path
import hashlib
import json
import os
import re
import sys

def main():
    root=Path(__file__).resolve().parents[1]
    dist=root/"frontend"/"dist"
    files=[p for p in dist.rglob("*") if p.is_file()]
    js=[p for p in files if p.suffix in (".js",".css",".html",".map")]
    if not js:
        raise RuntimeError("Build frontend before asset audit")
    chunks=[(p,p.read_bytes()) for p in js]
    secret_key=re.compile(r"(?:PASSWORD|API_KEY|ACCESS_TOKEN|SECRET|PRIVATE_KEY)",re.I)
    values={k:v for k,v in os.environ.items() if secret_key.search(k)}
    for f in (root/".env",root/"frontend"/".env",root/"frontend"/".env.local",root/"frontend"/".env.production",root/"frontend"/".env.production.local"):
        if f.is_file():
            for line in f.read_text(encoding="utf-8-sig").splitlines():
                m=re.match(r"^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$",line)
                if m and secret_key.search(m[1]):
                    v=m[2].split(" #",1)[0].strip().strip("'\"")
                    if v:values[m[1]]=v
    findings=[]
    for key,value in values.items():
        if key.startswith("VITE_") and value:
            findings.append({"kind":"sensitive_public_env_name","key":key})
        if len(value)>=8:
            needle=value.encode()
            for path,content in chunks:
                hits=content.count(needle)
                if hits:
                    # Report metadata only, never matching bytes or surrounding
                    # source. A literal match may be coincidental, but cannot
                    # be silently treated as safe.
                    findings.append({"kind":"configured_value_in_asset","key":key,
                                     "file":path.relative_to(dist).as_posix().replace(value,"[redacted]"),
                                     "asset_sha256":hashlib.sha256(content).hexdigest(),
                                     "matches":hits})
    for p,content in chunks:
        if re.search(rb"(?:bolt|neo4j)(?:\+s|\+ssc)?://|api\.openai\.com/v1|generativelanguage\.googleapis\.com",content,re.I):
            findings.append({"kind":"direct_backend_or_provider_address","file":p.name})
    for p in files:
        if p.name.startswith(".env"):
            findings.append({"kind":"environment_file_in_build","file":p.name})
    report={"assets":len(files),"scanned_text_assets":len(js),"configured_secret_names_checked":len(values),"findings":findings,"status":"FAIL" if findings else "PASS","limits":"Known provider/protocol addresses and configured literal values of at least eight characters; not exhaustive secret detection."}
    print("PHASE4K_BUILD="+json.dumps(report))
    if len(sys.argv)>1:Path(sys.argv[1]).write_text(json.dumps(report,indent=2),encoding="utf-8")
    return int(bool(findings))

if __name__=="__main__":
    raise SystemExit(main())
