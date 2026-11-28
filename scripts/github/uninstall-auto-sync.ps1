$ErrorActionPreference = 'Stop'
$taskName = 'ITAVIDEO GitHub Auto Sync'
$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($task) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "[ok] removed scheduled task: $taskName"
} else {
  Write-Host "[info] scheduled task not found: $taskName"
}
Write-Host 'The pre-commit secret guard in .git/hooks/pre-commit was left in place.'
