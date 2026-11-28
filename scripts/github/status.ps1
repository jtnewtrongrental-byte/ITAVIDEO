param([switch]$Quiet)
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Set-Location $root
Write-Host 'ITAVIDEO GitHub status' -ForegroundColor Cyan
Write-Host "Remote: $((git remote get-url origin 2>$null))"
Write-Host "Branch: $((git branch --show-current).Trim())"
Write-Host "Ahead/behind: $((git rev-list --left-right --count origin/main...HEAD 2>$null))"
Write-Host ''
git status --short
Write-Host ''
$task = Get-ScheduledTask -TaskName 'ITAVIDEO GitHub Auto Sync' -ErrorAction SilentlyContinue
if ($task) {
  $info = Get-ScheduledTaskInfo -TaskName 'ITAVIDEO GitHub Auto Sync'
  Write-Host "Scheduled task: $($task.State) / last run $($info.LastRunTime) / result $($info.LastTaskResult) / next $($info.NextRunTime)"
} else {
  Write-Host 'Scheduled task: not installed' -ForegroundColor Yellow
}
$log = Join-Path $root 'storage\logs\github-sync.log'
if (Test-Path $log) {
  Write-Host ''
  Write-Host 'Recent sync log:' -ForegroundColor Cyan
  Get-Content $log -Tail 15
}
