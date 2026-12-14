# Interactive, isolated three-hop rehearsal. Never uses the research database.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$work = Join-Path $env:TEMP ("guided-demo-" + [Guid]::NewGuid().ToString("N"))
$control = Join-Path $work "control"
$python = Join-Path $root ".venv\Scripts\python.exe"
if (!(Test-Path $python)) { throw "Project .venv not found." }
if (!(Test-Path (Join-Path $frontend "node_modules"))) { throw "Install frontend dependencies with npm ci first." }
$busy = Get-NetTCPConnection -LocalPort 17687,18000,15173 -State Listen -ErrorAction SilentlyContinue
if ($busy) { $busy | Select-Object LocalPort,OwningProcess; throw "Dedicated demo ports occupied; no existing service stopped." }
$null = New-Item -ItemType Directory -Path $work,$control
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
    VITE_DATA_MODE = "live"
    VITE_DEV_BACKEND_TARGET = "http://127.0.0.1:18000"
    VITE_API_BASE_URL = "/"
    VITE_WS_BASE_URL = "/"
}
$saved = @{}
$containerId = $null
$backend = $null
$client = $null
try {
    foreach ($key in $settings.Keys) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key,"Process")
        [Environment]::SetEnvironmentVariable($key,$settings[$key],"Process")
    }
    $name = "guided-demo-" + [Guid]::NewGuid().ToString("N")
    $containerId = docker run -d --name $name -p 127.0.0.1:17687:7687 -e NEO4J_AUTH=neo4j/phase4g-disposable-only neo4j:5-community
    if ($LASTEXITCODE -ne 0 -or !$containerId) { throw "Disposable Neo4j startup failed." }
    $backend = Start-Process -FilePath $python -ArgumentList "-m scripts.phase4g_controlled_runtime" -WorkingDirectory $root -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $work "backend.out.log") -RedirectStandardError (Join-Path $work "backend.err.log")
    $ready = $false
    for ($i=0; $i -lt 180; $i++) {
        if ($backend.HasExited) { throw "Controlled backend exited." }
        if (Test-Path (Join-Path $control "ready.json")) {
            try {
                $response = Invoke-WebRequest -Uri "http://127.0.0.1:18000/api/v1/health/detailed" -UseBasicParsing -TimeoutSec 2
                if ($response.StatusCode -eq 200) { $ready = $true; break }
            } catch {}
        }
        Start-Sleep -Seconds 1
    }
    if (!$ready) { throw "Controlled backend not ready." }
    $client = Start-Process -FilePath (Get-Command npm.cmd).Source -ArgumentList "run dev -- --host 127.0.0.1 --port 15173 --strictPort" -WorkingDirectory $frontend -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $work "frontend.out.log") -RedirectStandardError (Join-Path $work "frontend.err.log")
    $ready = $false
    for ($i=0; $i -lt 60; $i++) {
        if ($client.HasExited) { throw "Controlled frontend exited." }
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:15173/api/v1/health/detailed" -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200) { $ready = $true; break }
        } catch {}
        Start-Sleep -Seconds 1
    }
    if (!$ready) { throw "Controlled frontend proxy not ready." }
    Write-Host "CONTROLLED TEST: synthetic TEST A/B/C/D graph, controlled article/classifier/NLP. Actual isolated graph, risk engine and WebSocket."
    Start-Process "http://127.0.0.1:15173/#/overview"
    $null = Read-Host "Confirm browser WS is CONNECTED, then press Enter to inject the controlled event"
    New-Item -ItemType File -Path (Join-Path $control "high.trigger") -ErrorAction Stop | Out-Null
    $ready = $false
    for ($i=0; $i -lt 60; $i++) {
        if (Test-Path (Join-Path $control "high.json")) {
            $result = Get-Content (Join-Path $control "high.json") -Raw | ConvertFrom-Json
            if ($result.status -ne "ok") { throw ("Controlled event failed: " + $result.error) }
            $ready = $true; break
        }
        if ($backend.HasExited) { throw "Controlled backend exited." }
        Start-Sleep -Seconds 1
    }
    if (!$ready) { throw "Controlled event not confirmed." }
    Write-Host "Controlled event processed. In the isolated browser, click Controlled 3-hop demo on Overview. Refresh new risk data if notified."
    $null = Read-Host "Press Enter after completing the demonstration to stop only the isolated services"
} finally {
    if ($client -and !$client.HasExited) { taskkill /PID $client.Id /T /F }
    if ($backend -and !$backend.HasExited) { taskkill /PID $backend.Id /T /F }
    if ($containerId) { docker rm -f -v $containerId }
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key],"Process") }
    Write-Host "Isolated runtime logs and evidence: $work"
}
