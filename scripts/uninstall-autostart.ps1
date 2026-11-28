$ErrorActionPreference = 'Stop'
$taskName = 'ITAVIDEO App Autostart'
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  & schtasks.exe /Query /TN "$taskName" 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    & schtasks.exe /Delete /TN "$taskName" /F 2>$null | Out-Null
    Write-Host "[ok] removed logon task: $taskName"
  }
} finally {
  $ErrorActionPreference = $previous
}
try {
  Remove-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'ITAVIDEO' -ErrorAction SilentlyContinue
  Write-Host '[ok] removed per-user Run key'
} catch {
  Write-Host '[info] per-user Run key was not present'
}
$startup = [Environment]::GetFolderPath('Startup')
$startupShortcut = Join-Path $startup 'ITAVIDEO App Autostart.lnk'
if (Test-Path $startupShortcut) { Remove-Item $startupShortcut -Force; Write-Host '[ok] removed Startup shortcut' }
$desktop = [Environment]::GetFolderPath('Desktop')
$desktopShortcut = Join-Path $desktop 'ITAVIDEO.lnk'
if (Test-Path $desktopShortcut) { Remove-Item $desktopShortcut -Force; Write-Host '[ok] removed Desktop shortcut' }
$programs = [Environment]::GetFolderPath('Programs')
$menuShortcut = Join-Path $programs 'ITAVIDEO.lnk'
if (Test-Path $menuShortcut) { Remove-Item $menuShortcut -Force; Write-Host '[ok] removed Start Menu shortcut' }
Write-Host 'ITA Meet autostart removed. The running services were not stopped.'
