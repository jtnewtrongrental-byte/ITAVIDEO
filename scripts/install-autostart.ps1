param([switch]$OpenBrowser)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location $root
$taskName = 'ITAVIDEO App Autostart'
$startScript = Join-Path $PSScriptRoot 'start.ps1'
$xampp = if ($env:XAMPP_HOME) { $env:XAMPP_HOME } else { 'C:\xampp' }

if ($xampp -ne 'C:\xampp') {
  [Environment]::SetEnvironmentVariable('XAMPP_HOME', $xampp, 'User')
  $env:XAMPP_HOME = $xampp
}

$browserFlag = if ($OpenBrowser) { '' } else { ' -NoBrowser' }
$command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`" -Quiet$browserFlag"
$wsh = New-Object -ComObject WScript.Shell

# Scheduled task at logon. schtasks is used because it works without an elevated profile.
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  & schtasks.exe /Query /TN "$taskName" 2>$null | Out-Null
  $queryCode = $LASTEXITCODE
  if ($queryCode -eq 0) { & schtasks.exe /Delete /TN "$taskName" /F 2>$null | Out-Null }
  & schtasks.exe /Create /SC ONLOGON /TN "$taskName" /TR $command /F 2>$null | Out-Null
  $createCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $previous
}
if ($createCode -ne 0) {
  Write-Host '[warn] Could not register the logon task; the per-user Run key will handle sign-in.' -ForegroundColor Yellow
} else {
  Write-Host "[ok] registered logon task: $taskName"
}

# Per-user Run key is the most reliable no-admin logon mechanism.
$runInstalled = $false
try {
  $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
  New-Item -Path $runKey -Force | Out-Null
  New-ItemProperty -Path $runKey -Name 'ITAVIDEO' -Value $command -PropertyType String -Force | Out-Null
  $runInstalled = $true
  Write-Host '[ok] installed per-user Run key'
} catch {
  Write-Host '[warn] Could not install the per-user Run key.' -ForegroundColor Yellow
}

# Startup folder shortcut is only used if the Run key is unavailable.
$startup = [Environment]::GetFolderPath('Startup')
$startupShortcut = Join-Path $startup 'ITAVIDEO App Autostart.lnk'
if ($runInstalled) {
  if (Test-Path $startupShortcut) { Remove-Item $startupShortcut -Force }
  Write-Host '[ok] Startup shortcut skipped; the Run key is active'
} else {
  $shortcut = $wsh.CreateShortcut($startupShortcut)
  $shortcut.TargetPath = 'powershell.exe'
  $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`" -Quiet$browserFlag"
  $shortcut.WorkingDirectory = $root
  $shortcut.WindowStyle = 7
  $shortcut.Description = 'Start ITA Meet Apache/MySQL, LiveKit, and the realtime service at logon.'
  $shortcut.Save()
  Write-Host '[ok] installed Startup shortcut'
}

# Desktop launcher: starts the stack and opens the app.
$desktop = [Environment]::GetFolderPath('Desktop')
$desktopShortcut = Join-Path $desktop 'ITAVIDEO.lnk'
$launcher = $wsh.CreateShortcut($desktopShortcut)
$launcher.TargetPath = 'powershell.exe'
$launcher.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`""
$launcher.WorkingDirectory = $root
$launcher.IconLocation = "$env:SystemRoot\System32\SHELL32.dll,13"
$launcher.Description = 'Start and open ITA Meet'
$launcher.Save()
Write-Host '[ok] installed Desktop launcher'

$programs = [Environment]::GetFolderPath('Programs')
$menuShortcut = Join-Path $programs 'ITAVIDEO.lnk'
$menu = $wsh.CreateShortcut($menuShortcut)
$menu.TargetPath = 'powershell.exe'
$menu.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`""
$menu.WorkingDirectory = $root
$menu.IconLocation = "$env:SystemRoot\System32\SHELL32.dll,13"
$menu.Description = 'Start and open ITA Meet'
$menu.Save()
Write-Host '[ok] installed Start Menu launcher'

Write-Host ''
Write-Host 'ITA Meet autorun is installed. It starts at every Windows sign-in.'
Write-Host 'Desktop / Start Menu: ITAVIDEO'
Write-Host 'Disable: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\uninstall-autostart.ps1'
