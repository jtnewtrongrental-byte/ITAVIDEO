$ErrorActionPreference = 'Continue'
$taskName = 'ITAVIDEO App Autostart'
Write-Host 'ITAVIDEO autostart status' -ForegroundColor Cyan
$task = schtasks.exe /Query /TN $taskName /V /FO LIST 2>&1
if ($LASTEXITCODE -eq 0) {
  $task | Select-String -Pattern 'TaskName|Status|Next Run Time|Last Run Time|Last Result|Task To Run'
} else {
  Write-Host 'Scheduled task: not installed (the per-user Run key is the active mechanism)' -ForegroundColor Yellow
}
$runValue = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'ITAVIDEO' -ErrorAction SilentlyContinue).ITAVIDEO
Write-Host "Run key: $(if ($runValue) { 'installed' } else { 'missing' })"
if ($runValue) { Write-Host "  $runValue" }
$startup = [Environment]::GetFolderPath('Startup')
$startupShortcut = Join-Path $startup 'ITAVIDEO App Autostart.lnk'
Write-Host "Startup shortcut: $(Test-Path $startupShortcut)"
Write-Host "Desktop launcher: $(Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ITAVIDEO.lnk'))"
Write-Host ''
foreach ($port in @(80, 3306, 3001, 7880)) {
  $open = [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
  Write-Host "Port $port : $(if ($open) { 'listening' } else { 'closed' })"
}
exit 0
