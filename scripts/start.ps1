$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$run = Join-Path $root 'storage\run'
$logs = Join-Path $root 'storage\logs'
New-Item -ItemType Directory -Force -Path $run, $logs | Out-Null

function PortOpen([int]$port) {
  return [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
}
function Wait-Port([int]$port, [int]$seconds, [string]$label) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (PortOpen $port) { return $true }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "[warn] $label is not listening on port $port" -ForegroundColor Yellow
  return $false
}
function Save-Pid([string]$name, $process) {
  if ($process) { Set-Content -Path (Join-Path $run "$name.pid") -Value $process.Id -Encoding ascii }
}

if (-not (PortOpen 80)) {
  Write-Host 'Apache is not running. Starting XAMPP…' -ForegroundColor Cyan
  if (Test-Path 'C:\xampp\xampp_start.exe') {
    Start-Process -FilePath 'C:\xampp\xampp_start.exe' -WindowStyle Hidden
    Wait-Port 80 30 'Apache' | Out-Null
  } else {
    Write-Host '[warn] C:\xampp\xampp_start.exe not found. Start Apache manually.' -ForegroundColor Yellow
  }
}
if (-not (PortOpen 3306)) {
  Write-Host '[warn] MySQL/MariaDB is not listening on 3306. Meetings will not load until it starts.' -ForegroundColor Yellow
}

if (-not (Test-Path 'bin\livekit-server.exe')) {
  throw 'LiveKit is missing. Run setup.bat first.'
}
if (-not (PortOpen 7880)) {
  $out = Join-Path $logs 'livekit.out.log'
  $err = Join-Path $logs 'livekit.err.log'
  $proc = Start-Process -FilePath (Join-Path $root 'bin\livekit-server.exe') `
    -ArgumentList '--config', 'server\livekit.yaml' `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $out -RedirectStandardError $err
  Save-Pid 'livekit' $proc
  Wait-Port 7880 20 'LiveKit' | Out-Null
} else {
  Write-Host '[ok] LiveKit already running'
}

if (-not (PortOpen 3001)) {
  $node = (Get-Command node).Source
  $out = Join-Path $logs 'realtime.out.log'
  $err = Join-Path $logs 'realtime.err.log'
  $proc = Start-Process -FilePath $node `
    -ArgumentList 'server\src\index.js' `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $out -RedirectStandardError $err
  Save-Pid 'realtime' $proc
  Wait-Port 3001 20 'Realtime service' | Out-Null
} else {
  Write-Host '[ok] Realtime service already running'
}

Start-Sleep -Milliseconds 800
$healthy = $false
try {
  $response = Invoke-WebRequest -Uri 'http://localhost/ITAVIDEO/api/health' -UseBasicParsing -TimeoutSec 8
  $healthy = $response.StatusCode -eq 200
} catch {
  $healthy = $false
}

Write-Host ''
if ($healthy) {
  Write-Host 'ITA Meet is running.' -ForegroundColor Green
} else {
  Write-Host 'ITA Meet started with warnings. Check storage\logs and api/health.' -ForegroundColor Yellow
}
Write-Host 'App:   http://localhost/ITAVIDEO'
Write-Host 'Admin: admin@itameet.local'
if (Test-Path 'storage\install-credentials.txt') {
  Write-Host 'Credentials: storage\install-credentials.txt'
}
Write-Host 'Stop:  stop.bat'
Start-Process 'http://localhost/ITAVIDEO'

exit 0

