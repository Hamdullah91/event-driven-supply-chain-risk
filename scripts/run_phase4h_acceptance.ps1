# Read-only browser acceptance on dedicated loopback ports. No existing
# processes are terminated and no dependencies are installed.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$output = Join-Path $env:TEMP "phase4h-live-evidence"
$archive = Join-Path ([Environment]::GetFolderPath("Desktop")) "phase4h-live-evidence.zip"
$settings = @{
    PHASE4_LIVE_TEST_SERVER = "1"
    PHASE4C_MANAGE_BACKEND = "1"
    PHASE4_FIXTURE_CI = "0"
    PHASE4C_ISOLATED = "0"
    PHASE4_BACKEND_URL = "http://127.0.0.1:18000"
    PHASE4_FRONTEND_URL = "http://127.0.0.1:15173"
    VITE_DATA_MODE = "live"
    PHASE4_BROWSER_CHANNEL = "msedge"
    NEWS_POLLER_ENABLED = "false"
}
$saved = @{}
$busy = Get-NetTCPConnection -LocalPort 18000,15173 -State Listen -ErrorAction SilentlyContinue
if ($busy) {
    $busy | Select-Object LocalPort, OwningProcess
    throw "Dedicated test ports are busy. Do not stop unrelated services."
}
foreach ($key in $settings.Keys) {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
    [Environment]::SetEnvironmentVariable($key, $settings[$key], "Process")
}
$exitCode = 1
Push-Location $frontend
try {
    npx playwright test e2e/phase4h-contracts.pw.mjs --output $output
    $exitCode = $LASTEXITCODE
}
finally {
    Pop-Location
    foreach ($key in $settings.Keys) {
        [Environment]::SetEnvironmentVariable($key, $saved[$key], "Process")
    }
    if (Test-Path $output) {
        Compress-Archive -Path (Join-Path $output "*") -DestinationPath $archive -Force
        Write-Host "Evidence: $archive"
    }
}
git -C $root status
if ($exitCode -ne 0) { throw "Phase 4H acceptance failed; upload the evidence archive and terminal output." }
