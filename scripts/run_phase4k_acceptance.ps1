# One consolidated final local acceptance. Read-only research DB; no seed/reset.
# Hosted CI covers all database-writing tests on a disposable database.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$python = Join-Path $root ".venv\Scripts\python.exe"
if (!(Test-Path $python)) { throw "Existing project .venv is required." }
$branch = (git -C $root branch --show-current).Trim()
if ($branch -ne "feat/frontend-phase4") { throw "Run only from feat/frontend-phase4." }
$head = (git -C $root rev-parse HEAD).Trim()
if ((git -C $root status --porcelain)) { throw "Tracked/untracked working tree must be clean; no changes were discarded." }
$remote = (git -C $root rev-parse origin/feat/frontend-phase4).Trim()
if ($head -ne $remote) { throw "Local head must match fetched feature branch." }
$short = $head.Substring(0,7)
$output = Join-Path $env:TEMP ("phase4k-$short-" + [Guid]::NewGuid().ToString("N"))
$desktop = [Environment]::GetFolderPath("Desktop")
$busy = Get-NetTCPConnection -LocalPort 18000,15173 -State Listen -ErrorAction SilentlyContinue
if ($busy) { $busy | Select-Object LocalPort,OwningProcess; throw "Dedicated ports are busy. Do not stop unrelated services." }
New-Item -ItemType Directory -Path $output | Out-Null
Write-Host "Evidence directory (retained even if archiving fails): $output"
$settings = @{
    PHASE4_LIVE_TEST_SERVER="1"; PHASE4C_MANAGE_BACKEND="1"; PHASE4_FIXTURE_CI="0"
    PHASE4_PRODUCTION_PREVIEW="1"; PHASE4I_REAL="1"; PHASE4I_FOCUS="nvidia"
    PHASE4C_ISOLATED="0"; PHASE4G_ISOLATED="0"; PHASE4J_BASELINE="0"; PHASE4J_DEMO="0"
    PHASE4_BACKEND_URL="http://127.0.0.1:18000"; PHASE4_FRONTEND_URL="http://127.0.0.1:15173"
    VITE_DEV_BACKEND_TARGET="http://127.0.0.1:18000"; VITE_DATA_MODE="live"
    VITE_API_BASE_URL=""; VITE_WS_BASE_URL=""; PHASE4_BROWSER_CHANNEL="msedge"
    NEWS_POLLER_ENABLED="false"; HF_HUB_OFFLINE="1"; TRANSFORMERS_OFFLINE="1"
    PATH=((Split-Path -Parent $python)+";"+$env:PATH)
}
$saved=@{}
$steps=[ordered]@{}
function Invoke-Check([string]$name,[scriptblock]$command) {
    Write-Host ("=== "+$name+" ===")
    try {
        $global:LASTEXITCODE=0
        & $command
        $code=$LASTEXITCODE
        $steps[$name]=@{exitCode=$code;status= $(if ($code -eq 0) {"PASS"} else {"FAIL_OR_BLOCKED"})}
    } catch {
        $steps[$name]=@{exitCode=1;status="FAIL_OR_BLOCKED";errorType=$_.Exception.GetType().Name}
        Write-Warning ("Step failed: "+$name+"; continuing independent checks.")
    }
}
function Invoke-Browser([string]$name,[string[]]$files) {
    $dir=Join-Path $output $name
    Invoke-Check $name { npx --no-install playwright test @files --output $dir }
}
foreach ($key in $settings.Keys) {
    $saved[$key]=[Environment]::GetEnvironmentVariable($key,"Process")
    [Environment]::SetEnvironmentVariable($key,$settings[$key],"Process")
}
Push-Location $root
try {
    Invoke-Check "research-model-nlp" { & $python -m scripts.evaluate_phase4k --offline --live --model --output (Join-Path $output "evaluation") }
    Invoke-Check "trained-model-tests" { & $python -m pytest -q tests/test_event_classifier.py }
    Push-Location $frontend
    try {
        Invoke-Check "npm-ci" { npm ci }
        if ($steps["npm-ci"].exitCode -eq 0) {
            Invoke-Check "npm-audit" { npm audit }
            Invoke-Check "lint" { npm run lint }
            Invoke-Check "frontend-tests" { npm test }
            Invoke-Check "build" { npm run build }
            if ($steps["build"].exitCode -eq 0) {
                Invoke-Check "build-boundary" { & $python (Join-Path $root "scripts\audit_phase4k_build.py") (Join-Path $output "build-audit.json") }
                Invoke-Browser "actual-product-and-provider" @("e2e/phase4f-product.pw.mjs")
                Invoke-Browser "actual-contracts" @("e2e/phase4h-contracts.pw.mjs","e2e/phase4e-live.pw.mjs")
                Invoke-Browser "actual-release" @("e2e/phase4k-release.pw.mjs")
                Invoke-Browser "actual-visual" @("e2e/phase4j-visual.pw.mjs")
                Invoke-Browser "reference-performance" @("e2e/phase4i-performance.pw.mjs")
            } else {$steps["browser"]=@{status="BLOCKED";exitCode=1}}
        } else {$steps["frontend"]=@{status="BLOCKED";exitCode=1}}
    } finally { Pop-Location }
    Invoke-Check "research-after" { & $python -m scripts.evaluate_phase4k --live --output (Join-Path $output "after") }
    $beforeFile=Join-Path $output "evaluation\graph-evaluation.json"
    $afterFile=Join-Path $output "after\graph-evaluation.json"
    $same=$false
    if ((Test-Path $beforeFile) -and (Test-Path $afterFile)) {
        $same=((Get-Content $beforeFile -Raw | ConvertFrom-Json).graph_sha256 -eq (Get-Content $afterFile -Raw | ConvertFrom-Json).graph_sha256)
    }
    $steps["research-unchanged"]=@{status=$(if ($same) {"PASS"} else {"FAIL_OR_BLOCKED"});exitCode=$(if ($same) {0} else {1})}
    $provider=Get-ChildItem $output -Recurse -Filter "phase4f-agent-evidence.json" | Select-Object -First 1
    $providerOK=$false
    if ($provider) {$providerOK=((Get-Content $provider.FullName -Raw | ConvertFrom-Json).status -eq "EVIDENCE_RETURNED")}
    $steps["actual-provider"]=@{status=$(if ($providerOK) {"PASS_EVIDENCE_RETURNED"} else {"BLOCKED"});exitCode=$(if ($providerOK) {0} else {1})}
} finally {
    $clean=!(git -C $root status --porcelain)
    $end=(git -C $root rev-parse HEAD).Trim()
    $steps["clean-exact-head"]=@{status=$(if ($clean -and $end -eq $head) {"PASS"} else {"FAIL"});exitCode=$(if ($clean -and $end -eq $head) {0} else {1})}
    @{sha=$head;endSha=$end;branch=$branch;clean=[bool]$clean;steps=$steps} | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $output "phase4k-manifest.json") -Encoding UTF8
    Pop-Location
    foreach ($key in $settings.Keys) {[Environment]::SetEnvironmentVariable($key,$saved[$key],"Process")}
    & $python (Join-Path $root "scripts\recover_phase4k_evidence.py") --folder $output --destination $desktop
    if ($LASTEXITCODE -ne 0) { Write-Warning "Archive failed; evidence remains at $output" }
    $steps | ConvertTo-Json -Depth 5
}
git -C $root status
if (@($steps.Values | Where-Object {$_.exitCode -ne 0}).Count -gt 0) {throw "One or more final acceptance checks failed or were blocked. Upload the one evidence archive; do not rerun individual steps."}
