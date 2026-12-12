# Final Phase 4I read-only production benchmark and lifecycle acceptance.
# Installs the verified pinned lockfile; no database writes or unrelated process termination.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$head = (git -C $root rev-parse --short HEAD).Trim()
if ($LASTEXITCODE -ne 0) { throw "Cannot resolve repository head." }
$output = Join-Path $env:TEMP ("phase4i-$head-" + [Guid]::NewGuid().ToString("N"))
$archive = Join-Path ([Environment]::GetFolderPath("Desktop")) "phase4i-$head-evidence.zip"
$settings = @{
    PHASE4_LIVE_TEST_SERVER = "1"
    PHASE4C_MANAGE_BACKEND = "1"
    PHASE4_FIXTURE_CI = "0"
    PHASE4_PRODUCTION_PREVIEW = "1"
    PHASE4I_REAL = "1"
    PHASE4_BACKEND_URL = "http://127.0.0.1:18000"
    PHASE4_FRONTEND_URL = "http://127.0.0.1:15173"
    VITE_DEV_BACKEND_TARGET = "http://127.0.0.1:18000"
    VITE_DATA_MODE = "live"
    VITE_API_BASE_URL = ""
    VITE_WS_BASE_URL = ""
    PHASE4_BROWSER_CHANNEL = "msedge"
    NEWS_POLLER_ENABLED = "false"
}
$saved = @{}
$busy = Get-NetTCPConnection -LocalPort 18000,15173 -State Listen -ErrorAction SilentlyContinue
if ($busy) { $busy | Select-Object LocalPort, OwningProcess; throw "Dedicated test ports are busy. Do not stop unrelated services." }
foreach ($key in $settings.Keys) {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
    [Environment]::SetEnvironmentVariable($key, $settings[$key], "Process")
}
$exitCode = 1
Push-Location $frontend
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "Pinned dependency installation failed." }
    npm audit
    if ($LASTEXITCODE -ne 0) { throw "Dependency audit reported findings; retain the terminal output." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Production build failed." }
    npx --no-install playwright test e2e/phase4i-performance.pw.mjs --output $output
    $exitCode = $LASTEXITCODE
}
finally {
    Pop-Location
    foreach ($key in $settings.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], "Process") }
    if (Test-Path $output) {
        Compress-Archive -Path (Join-Path $output "*") -DestinationPath $archive -Force
        Write-Host "Evidence: $archive"
    }
}
git -C $root status
if ($exitCode -ne 0) { throw "Phase 4I benchmark failed; retain terminal output and evidence archive." }
