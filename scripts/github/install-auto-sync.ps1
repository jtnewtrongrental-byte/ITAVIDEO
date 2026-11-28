$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Set-Location $root
$remote = 'https://github.com/jtnewtrongrental-byte/ITAVIDEO.git'
$taskName = 'ITAVIDEO GitHub Auto Sync'

if (-not (Test-Path (Join-Path $root '.git'))) { throw 'This folder is not a Git repository.' }

# Keep repository identity aligned with the owner account.
git config user.name 'jtnewtrongrental-byte'
git config user.email 'jtnewtrong.rental@gmail.com'
$existingRemote = git remote get-url origin 2>$null
if ($LASTEXITCODE -ne 0 -or -not $existingRemote) {
  git remote add origin $remote
} else {
  git remote set-url origin $remote
}
$branch = (git branch --show-current).Trim()
if ($branch -eq 'master') {
  git branch -m main
  Write-Host '[ok] renamed local branch master -> main'
}

# Block sensitive files even if someone force-adds them later.
$hookDir = Join-Path $root '.git\hooks'
New-Item -ItemType Directory -Force -Path $hookDir | Out-Null
$hookPath = Join-Path $hookDir 'pre-commit'
$hook = @'
#!/bin/sh
# Block secrets and generated/runtime files from ever being committed.
blocked=""
for f in $(git diff --cached --name-only --diff-filter=ACM); do
  case "$f" in
    .env|*/.env|.env.bak-*|*/.env.bak-*|server/livekit.yaml|*/server/livekit.yaml|storage/install-credentials.txt|*/storage/install-credentials.txt|bin/livekit-server.exe|*/bin/livekit-server.exe)
      blocked="$blocked $f" ;;
    node_modules/*|*/node_modules/*|assets/*|*/assets/*|storage/logs/*|*/storage/logs/*|storage/screenshots/*|*/storage/screenshots/*|storage/uploads/*|*/storage/uploads/*|storage/recordings/*|*/storage/recordings/*)
      blocked="$blocked $f" ;;
  esac
done
if [ -n "$blocked" ]; then
  echo "Commit blocked. Protected paths:$blocked" >&2
  echo "Remove them from the staging area; .gitignore should handle normal cases." >&2
  exit 1
fi
exit 0
'@
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($hookPath, $hook.Replace("`r`n", "`n"), $utf8NoBom)
Write-Host '[ok] installed .git/hooks/pre-commit secret guard'

# A five-minute interactive task plus an at-logon run. It runs as this user while signed in.
$syncScript = Join-Path $PSScriptRoot 'auto-sync.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$syncScript`" -Quiet" -WorkingDirectory $root
$triggerLogon = New-ScheduledTaskTrigger -AtLogOn
$triggerRepeat = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(1)) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$task = New-ScheduledTask -Action $action -Trigger @($triggerLogon, $triggerRepeat) -Principal $principal -Description 'Auto-commit, pull contributor updates, and push ITAVIDEO to GitHub.'
try {
  Register-ScheduledTask -TaskName $taskName -InputObject $task -Force | Out-Null
  Write-Host "[ok] registered scheduled task: $taskName (every 5 minutes + at logon)"
} catch {
  Write-Host '[warn] ScheduledTasks registration failed; trying schtasks fallback.' -ForegroundColor Yellow
  $command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$syncScript`" -Quiet"
  & schtasks.exe /Create /TN $taskName /SC MINUTE /MO 5 /TR $command /F | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not register the auto-sync scheduled task. Run this script in an elevated PowerShell window.' }
  Write-Host "[ok] registered scheduled task with schtasks: $taskName"
}

# Also run once at logon without needing an elevated task. This is a per-user
# Startup shortcut, so it works even when ScheduledTasks registration is limited.
try {
  $startup = [Environment]::GetFolderPath('Startup')
  $shortcutPath = Join-Path $startup 'ITAVIDEO GitHub Auto Sync.lnk'
  $wsh = New-Object -ComObject WScript.Shell
  $shortcut = $wsh.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = 'powershell.exe'
  $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$syncScript`" -Quiet"
  $shortcut.WorkingDirectory = $root
  $shortcut.WindowStyle = 7
  $shortcut.Description = 'Push local ITAVIDEO changes and pull contributor updates.'
  $shortcut.Save()
  Write-Host '[ok] installed logon startup shortcut'
} catch {
  Write-Host '[warn] could not create the logon startup shortcut.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Auto-sync installed.'
Write-Host 'Remote: https://github.com/jtnewtrongrental-byte/ITAVIDEO'
Write-Host 'Log:    storage\logs\github-sync.log'
Write-Host 'Run now: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\auto-sync.ps1'
Write-Host ''
Write-Host 'Running the first sync now...' -ForegroundColor Cyan
& $syncScript
