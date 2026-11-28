$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$failed = $false

Write-Host 'ITA Meet healthcheck' -ForegroundColor Cyan
foreach ($port in @(80, 3306, 3001, 7880)) {
  $open = [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
  if ($open) { Write-Host "[ok] port $port listening" -ForegroundColor Green }
  else { Write-Host "[fail] port $port is not listening" -ForegroundColor Red; $failed = $true }
}

try {
  $api = Invoke-WebRequest -Uri 'http://localhost/ITAVIDEO/api/health' -UseBasicParsing -TimeoutSec 8
  Write-Host "[ok] PHP API $($api.StatusCode)" -ForegroundColor Green
  Write-Host $api.Content
  if ($api.StatusCode -ne 200) { $failed = $true }
} catch {
  Write-Host "[fail] PHP API: $($_.Exception.Message)" -ForegroundColor Red
  $failed = $true
}

try {
  $node = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/health' -UseBasicParsing -TimeoutSec 5
  Write-Host "[ok] realtime $($node.StatusCode)" -ForegroundColor Green
} catch {
  Write-Host "[fail] realtime: $($_.Exception.Message)" -ForegroundColor Red
  $failed = $true
}

if (-not (Test-Path 'assets\.vite\manifest.json')) {
  Write-Host '[fail] frontend bundle missing. Run: npm run build' -ForegroundColor Red
  $failed = $true
}

if ($failed) { exit 1 }
Write-Host 'All checks passed.' -ForegroundColor Green
