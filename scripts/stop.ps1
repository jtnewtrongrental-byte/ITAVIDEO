param([switch]$All)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$run = Join-Path $root 'storage\run'

function Stop-Managed([string]$name, [string]$expectedName) {
  $file = Join-Path $run "$name.pid"
  if (-not (Test-Path $file)) { return }
  $id = [int](Get-Content $file -ErrorAction SilentlyContinue)
  if ($id -le 0) { Remove-Item $file -Force; return }
  $process = Get-Process -Id $id -ErrorAction SilentlyContinue
  if ($process -and ($process.ProcessName -like "$expectedName*")) {
    Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
    Write-Host "[ok] stopped $name (PID $id)"
  } else {
    Write-Host "[info] $name PID $id is not running"
  }
  Remove-Item $file -Force -ErrorAction SilentlyContinue
}

Stop-Managed 'realtime' 'node'
Stop-Managed 'livekit' 'livekit'

if ($All) {
  $xampp = if ($env:XAMPP_HOME) { $env:XAMPP_HOME } else { 'C:\xampp' }
  $stopper = Join-Path $xampp 'xampp_stop.exe'
  if (Test-Path $stopper) {
    Start-Process -FilePath $stopper -WindowStyle Hidden
    Write-Host '[ok] asked XAMPP to stop Apache and MySQL'
  }
}
Write-Host 'ITA Meet background services stopped.'
