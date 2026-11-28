param(
  [switch]$InstallAutostart,
  [switch]$Start,
  [switch]$NoBrowser,
  [switch]$Check
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location $root
$defaultXampp = 'C:\xampp'
$xampp = if ($env:XAMPP_HOME) { $env:XAMPP_HOME } else { $defaultXampp }
$php = Join-Path $xampp 'php\php.exe'
$mysql = Join-Path $xampp 'mysql\bin\mysql.exe'
$nodeDir = 'C:\Program Files\nodejs'
$gitDir = 'C:\Program Files\Git\cmd'

function Refresh-Path {
  $parts = @()
  if (Test-Path $nodeDir) { $parts += $nodeDir }
  if (Test-Path $gitDir) { $parts += $gitDir }
  if (Test-Path (Join-Path $xampp 'php')) { $parts += (Join-Path $xampp 'php') }
  if (Test-Path (Join-Path $xampp 'mysql\bin')) { $parts += (Join-Path $xampp 'mysql\bin') }
  if ($parts.Count -gt 0) { $env:Path = ($parts -join ';') + ';' + $env:Path }
}
function Write-Step([string]$Text) { Write-Host "`n== $Text ==" -ForegroundColor Cyan }
function Wait-Port([int]$port, [int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { return $true }
    Start-Sleep -Milliseconds 600
  }
  return $false
}
function Install-WingetPackage([string]$Id, [string]$Label) {
  if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
    throw "$Label is missing and winget is unavailable. Install it manually."
  }
  Write-Host "Installing $Label with winget..." -ForegroundColor Yellow
  & winget.exe install --id $Id --exact --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
  Start-Sleep -Seconds 3
  Refresh-Path
}
function Ensure-Xampp {
  if (Test-Path $php) { return }
  if ($Check) { throw "XAMPP is missing at $xampp. Run without -Check to auto-install." }
  Write-Step 'Installing XAMPP'
  try {
    Install-WingetPackage 'ApacheFriends.Xampp.8.2' 'XAMPP 8.2'
  } catch {
    Write-Host 'Automatic XAMPP installation failed.' -ForegroundColor Red
    Write-Host 'Install XAMPP 8.2 from https://www.apachefriends.org/download.html, then run this again.' -ForegroundColor Yellow
    throw
  }
  if (-not (Test-Path $php)) {
    $candidate = 'C:\xampp'
    if (Test-Path (Join-Path $candidate 'php\php.exe')) {
      $script:xampp = $candidate
    } else {
      throw "XAMPP was installed but PHP was not found at $php."
    }
  }
}
function Ensure-Node {
  Refresh-Path
  if (Get-Command node -ErrorAction SilentlyContinue) { return }
  if ($Check) { throw 'Node.js is missing. Run without -Check to auto-install.' }
  Write-Step 'Installing Node.js'
  try {
    Install-WingetPackage 'OpenJS.NodeJS.LTS' 'Node.js LTS'
  } catch {
    Write-Host 'Install Node.js 20.19+ from https://nodejs.org/ and run this again.' -ForegroundColor Yellow
    throw
  }
  Refresh-Path
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js was installed but is not available in PATH yet. Sign out and in, then rerun.' }
}
function Ensure-Services {
  $needApache = -not (Get-NetTCPConnection -State Listen -LocalPort 80 -ErrorAction SilentlyContinue)
  $needMysql = -not (Get-NetTCPConnection -State Listen -LocalPort 3306 -ErrorAction SilentlyContinue)
  if (-not ($needApache -or $needMysql)) { return }
  if ($Check) { Write-Host 'XAMPP services are stopped; start Apache and MySQL.' -ForegroundColor Yellow; return }
  Write-Step 'Starting XAMPP services'
  if ($needApache -and $needMysql -and (Test-Path (Join-Path $xampp 'xampp_start.exe'))) {
    Start-Process -FilePath (Join-Path $xampp 'xampp_start.exe') -WindowStyle Hidden
  } else {
    if ($needApache -and (Test-Path (Join-Path $xampp 'apache_start.bat'))) {
      Start-Process -FilePath (Join-Path $xampp 'apache_start.bat') -WindowStyle Hidden
    }
    if ($needMysql -and (Test-Path (Join-Path $xampp 'mysql_start.bat'))) {
      Start-Process -FilePath (Join-Path $xampp 'mysql_start.bat') -WindowStyle Hidden
    }
  }
  Wait-Port 80 30 | Out-Null
  Wait-Port 3306 30 | Out-Null
}

Refresh-Path
Write-Step 'ITA Meet portable bootstrap'
Write-Host "Project: $root"
Write-Host "XAMPP:   $xampp"

Ensure-Xampp
Ensure-Node
if (Test-Path (Join-Path $root '.git')) {
  if (-not (Get-Command git -ErrorAction SilentlyContinue) -and -not $Check) {
    try { Install-WingetPackage 'Git.Git' 'Git' } catch { Write-Host '[warn] Git is unavailable; auto-sync cannot be installed.' -ForegroundColor Yellow }
  }
}
Ensure-Services

if ($Check) {
  $dbStatus = if (Test-Path '.env') {
    & (Join-Path $xampp 'php\php.exe') scripts/check-db.php 2>$null
    $LASTEXITCODE
  } else { 'missing .env' }
  Write-Host "PHP:   $php"
  Write-Host "Node:  $((Get-Command node -ErrorAction SilentlyContinue).Source)"
  Write-Host "DB:    $dbStatus"
  Write-Host "Env:   $(Test-Path '.env')"
  Write-Host "Build: $(Test-Path 'assets\.vite\manifest.json')"
  Write-Host "LiveKit: $(Test-Path 'bin\livekit-server.exe')"
  exit 0
}

$needsSetup = $false
if (-not (Test-Path '.env')) {
  & $php scripts/generate-env.php
  $needsSetup = $true
} else {
  & $php scripts/check-db.php 2>$null | Out-Null
  $dbCode = $LASTEXITCODE
  if ($dbCode -eq 2) {
    $backup = ".env.bak-" + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Move-Item '.env' $backup
    Write-Host "[warn] The copied .env did not match this PC's database. Moved it to $backup and generated a new one." -ForegroundColor Yellow
    & $php scripts/generate-env.php
    $needsSetup = $true
  }
}
if (-not (Test-Path 'bin\livekit-server.exe') -or -not (Test-Path 'assets\.vite\manifest.json') -or -not (Test-Path 'node_modules\vite') -or -not (Test-Path 'server\livekit.yaml')) {
  $needsSetup = $true
}

if ($needsSetup) {
  Write-Step 'Installing ITA Meet'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'setup.ps1')
  if ($LASTEXITCODE -ne 0) { throw 'ITA Meet setup failed.' }
} else {
  Write-Host '[ok] ITA Meet is already installed.' -ForegroundColor Green
}

if ($InstallAutostart) {
  Write-Step 'Installing Windows autostart'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'install-autostart.ps1')
}

if ($Start) {
  Write-Step 'Starting ITA Meet'
  $startArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'start.ps1'))
  if ($NoBrowser) { $startArgs += '-NoBrowser' }
  & powershell.exe @startArgs
}

Write-Host ''
Write-Host 'Done. App: http://localhost/ITAVIDEO' -ForegroundColor Green
exit 0
