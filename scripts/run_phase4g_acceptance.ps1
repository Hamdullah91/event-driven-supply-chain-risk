# Explicitly isolated acceptance. No production graph or news database access.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$work = Join-Path $env:TEMP ("phase4g-" + [Guid]::NewGuid().ToString("N"))
$control = Join-Path $work "control"
$browser = Join-Path $work "browser"
$archive = Join-Path ([Environment]::GetFolderPath("Desktop")) "phase4g-controlled-evidence.zip"
$settings = @{
    PHASE4G_ISOLATED = "1"
    PHASE4C_ISOLATED = "0"
    NEO4J_URI = "bolt://127.0.0.1:17687"
    NEO4J_USERNAME = "neo4j"
    NEO4J_PASSWORD = "phase4g-disposable-only"
    NEO4J_DATABASE = "neo4j"
    NEWS_POLLER_ENABLED = "false"
    NEWS_API_KEY = ""
    LLM_API_KEY = ""
    NEWS_DATABASE_PATH = (Join-Path $control "isolated-news.sqlite")
    PHASE4G_CONTROL_DIR = $control
    PHASE4_LIVE_TEST_SERVER = "1"
    PHASE4C_MANAGE_BACKEND = "0"
    PHASE4_FIXTURE_CI = "0"
    PHASE4_BACKEND_URL = "http://127.0.0.1:18000"
    PHASE4_FRONTEND_URL = "http://127.0.0.1:15173"
    PHASE4_BROWSER_CHANNEL = "msedge"
    VITE_DATA_MODE = "live"
}
$busy = Get-NetTCPConnection -LocalPort 17687,18000,15173 -State Listen -ErrorAction SilentlyContinue
if ($busy) { $busy | Select-Object LocalPort,OwningProcess; throw "Dedicated acceptance ports occupied; no existing services stopped." }
$null = New-Item -ItemType Directory -Path $work,$control
$saved = @{}
$containerId = $null
$server = $null
$testExit = 1
try {
    foreach ($key in $settings.Keys) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key,"Process")
        [Environment]::SetEnvironmentVariable($key,$settings[$key],"Process")
    }
    $name = "phase4g-" + [Guid]::NewGuid().ToString("N")
    $containerId = docker run -d --name $name -p 127.0.0.1:17687:7687 -e NEO4J_AUTH=neo4j/phase4g-disposable-only neo4j:5-community
    if ($LASTEXITCODE -ne 0 -or !$containerId) { throw "Disposable Neo4j startup failed" }
    $server = Start-Process -FilePath (Get-Command python).Source -ArgumentList "-m scripts.phase4g_controlled_runtime" -WorkingDirectory $root -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $work "runtime.stdout.log") -RedirectStandardError (Join-Path $work "runtime.stderr.log")
    $ready = $false
    for ($i=0; $i -lt 180; $i++) {
        if ($server.HasExited) { throw "Controlled backend exited; inspect runtime.stderr.log in archive" }
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:18000/api/v1/health/detailed" -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200 -and (Test-Path (Join-Path $control "ready.json"))) { $ready=$true; break }
        } catch {}
        Start-Sleep -Seconds 1
    }
    if (!$ready) { throw "Controlled runtime readiness failed" }
    Push-Location $frontend
    try {
        npx playwright test e2e/phase4g-controlled.pw.mjs --output $browser
        $testExit = $LASTEXITCODE
    } finally { Pop-Location }
} finally {
    if ($server -and !$server.HasExited) { taskkill /PID $server.Id /T /F }
    if ($containerId) { docker rm -f -v $containerId }
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key],"Process") }
    # Exclude the temporary SQLite store; include only JSON and test logs.
    $evidence = Join-Path $work "evidence"
    $null = New-Item -ItemType Directory -Path $evidence
    Copy-Item (Join-Path $control "*.json") $evidence -ErrorAction SilentlyContinue
    Copy-Item (Join-Path $work "*.log") $evidence -ErrorAction SilentlyContinue
    if (Test-Path $browser) { Copy-Item $browser $evidence -Recurse }
    Compress-Archive -Path (Join-Path $evidence "*") -DestinationPath $archive -Force
    Write-Host "Evidence: $archive"
}
git -C $root status
if ($testExit -ne 0) { throw "Phase 4G controlled acceptance failed; upload evidence ZIP" }
