param(
  [switch]$NoBrowser,
  [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$xampp = if ($env:XAMPP_HOME) { $env:XAMPP_HOME } else { 'C:\xampp' }
$run = Join-Path $root 'storage\run'
$logs = Join-Path $root 'storage\logs'
New-Item -ItemType Directory -Force -Path $run, $logs | Out-Null

function Write-Info([string]$Text, [string]$Color = 'Gray') {
  if (-not $Quiet) { Write-Host $Text -ForegroundColor $Color }
}
function PortOpen([int]$port) {
  return [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
}
function Wait-Port([int]$port, [int]$seconds, [string]$label) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (PortOpen $port) { return $true }
    Start-Sleep -Milliseconds 500
  }
  Write-Info "[warn] $label is not listening on port $port" 'Yellow'
  return $false
}
function Save-Pid([string]$name, $process) {
  if ($process) { Set-Content -Path (Join-Path $run "$name.pid") -Value $process.Id -Encoding ascii }
}

if (-not (Test-Path (Join-Path $xampp 'php\php.exe'))) {
  throw "XAMPP was not found at $xampp. Run INSTALL-AND-RUN.bat first."
}
if (-not (Test-Path '.env') -or -not (Test-Path 'assets\.vite\manifest.json') -or -not (Test-Path 'server\livekit.yaml')) {
  throw 'ITA Meet is not installed yet. Run INSTALL-AND-RUN.bat or setup.bat first.'
}

$needApache = -not (PortOpen 80)
$needMysql = -not (PortOpen 3306)
if ($needApache -and $needMysql) {
  Write-Info 'Apache and MySQL are stopped. Starting XAMPP…' 'Cyan'
  $starter = Join-Path $xampp 'xampp_start.exe'
  if (Test-Path $starter) { Start-Process -FilePath $starter -WindowStyle Hidden }
  Wait-Port 80 30 'Apache' | Out-Null
  Wait-Port 3306 30 'MySQL/MariaDB' | Out-Null
} elseif ($needApache) {
  Write-Info 'Apache is stopped. Starting Apache…' 'Cyan'
  $starter = Join-Path $xampp 'apache_start.bat'
  if (Test-Path $starter) { Start-Process -FilePath $starter -WindowStyle Hidden }
  Wait-Port 80 25 'Apache' | Out-Null
} elseif ($needMysql) {
  Write-Info 'MySQL/MariaDB is stopped. Starting MySQL…' 'Cyan'
  $starter = Join-Path $xampp 'mysql_start.bat'
  if (Test-Path $starter) { Start-Process -FilePath $starter -WindowStyle Hidden }
  Wait-Port 3306 30 'MySQL/MariaDB' | Out-Null
}
if (-not (PortOpen 3306)) { throw 'MariaDB is not listening on port 3306. Open XAMPP and start MySQL.' }

if (-not (Test-Path 'bin\livekit-server.exe')) {
  throw 'LiveKit is missing. Run setup.bat / INSTALL-AND-RUN.bat first.'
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
  Write-Info '[ok] LiveKit already running'
}

if (-not (PortOpen 3001)) {
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if (-not $nodeCommand) { throw 'Node.js is missing. Run INSTALL-AND-RUN.bat first.' }
  $out = Join-Path $logs 'realtime.out.log'
  $err = Join-Path $logs 'realtime.err.log'
  $proc = Start-Process -FilePath $nodeCommand.Source `
    -ArgumentList 'server\src\index.js' `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $out -RedirectStandardError $err
  Save-Pid 'realtime' $proc
  Wait-Port 3001 20 'Realtime service' | Out-Null
} else {
  Write-Info '[ok] Realtime service already running'
}

Start-Sleep -Milliseconds 800
$healthy = $false
try {
  $response = Invoke-WebRequest -Uri 'http://localhost/ITAVIDEO/api/health' -UseBasicParsing -TimeoutSec 8
  $healthy = $response.StatusCode -eq 200
} catch {
  $healthy = $false
}

Write-Info ''
if ($healthy) {
  Write-Info 'ITA Meet is running.' 'Green'
} else {
  Write-Info 'ITA Meet started with warnings. Check storage\logs and api/health.' 'Yellow'
}
Write-Info 'App:   http://localhost/ITAVIDEO'
Write-Info 'Admin: admin@itameet.local'
if (Test-Path 'storage\install-credentials.txt') { Write-Info 'Credentials: storage\install-credentials.txt' }
Write-Info 'Stop:  stop.bat'
if (-not $NoBrowser) { Start-Process 'http://localhost/ITAVIDEO' }

exit 0
