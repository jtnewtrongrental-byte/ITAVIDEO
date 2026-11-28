$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$xampp = if ($env:XAMPP_HOME) { $env:XAMPP_HOME } else { 'C:\xampp' }
Write-Host 'ITA Meet is source-available and donation-required. See LICENSE and DONATE.md.' -ForegroundColor Yellow
function Write-Step($text) { Write-Host "`n== $text ==" -ForegroundColor Cyan }
function Assert-Command($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "$name was not found. $hint" }
}

$php = Join-Path $xampp 'php\php.exe'
if (-not (Test-Path $php)) {
  $phpCommand = Get-Command php -ErrorAction SilentlyContinue
  if (-not $phpCommand) { throw "PHP was not found at $php and XAMPP is not installed. Run INSTALL-AND-RUN.bat from a new PC." }
  $php = $phpCommand.Source
}
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCommand) { throw 'Node.js 20.19+ is required. Run INSTALL-AND-RUN.bat so it can install Node automatically.' }
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCommand) { throw 'npm.cmd was not found. Reinstall Node.js.' }
$mysql = Join-Path $xampp 'mysql\bin\mysql.exe'

Write-Step 'Checking prerequisites'
$phpVersion = & $php -r "echo PHP_VERSION;"
$nodeVersion = & $nodeCommand.Source -v
Write-Host "PHP $phpVersion / Node $nodeVersion"
if (-not (Test-Path $mysql)) { throw "XAMPP MariaDB was not found at $mysql. Install XAMPP 8.2+ or set XAMPP_HOME." }
if (-not (Get-NetTCPConnection -State Listen -LocalPort 3306 -ErrorAction SilentlyContinue)) {
  throw 'MariaDB is not listening on port 3306. Start MySQL in the XAMPP control panel.'
}

Write-Step 'Preparing environment'
if (-not (Test-Path '.env')) { & $php scripts/generate-env.php }
if (-not (Test-Path 'bin\livekit-server.exe')) {
  Write-Host 'Downloading LiveKit server 1.13.11…'
  $zip = Join-Path $root 'bin\livekit.zip'
  New-Item -ItemType Directory -Force -Path (Join-Path $root 'bin') | Out-Null
  Invoke-WebRequest -Uri 'https://github.com/livekit/livekit/releases/download/v1.13.11/livekit_1.13.11_windows_amd64.zip' -OutFile $zip -UseBasicParsing
  $hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
  if ($hash -ne '5d071ea43339f0140d24a66f0b2ff8a7bf6c4d0dceb19b30abca835670213667') { throw "LiveKit checksum mismatch: $hash" }
  Expand-Archive -Path $zip -DestinationPath (Join-Path $root 'bin') -Force
  Remove-Item $zip -Force
  Write-Host '[ok] LiveKit downloaded and verified'
}

Write-Step 'Installing Node dependencies'
& $npmCommand.Source install --no-audit --no-fund
if ($LASTEXITCODE -ne 0 -and -not (Test-Path 'node_modules\vite')) { throw 'npm install failed.' }

Write-Step 'Creating database, schema, and administrator'
& $php scripts/install.php
if ($LASTEXITCODE -ne 0) { throw 'install.php failed.' }
& $php scripts/make-icons.php | Out-Null

Write-Step 'Building the web app'
& $npmCommand.Source run build
if (-not (Test-Path 'assets\.vite\manifest.json')) { throw 'Vite build did not produce assets/.vite/manifest.json.' }

Write-Step 'Setup complete'
Write-Host "App:   http://localhost/ITAVIDEO"
Write-Host "Admin: admin@itameet.local"
if (Test-Path 'storage\install-credentials.txt') {
  Write-Host 'Credentials: storage\install-credentials.txt'
}
Write-Host "`nNext: double-click start.bat, or run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start.ps1"

exit 0
