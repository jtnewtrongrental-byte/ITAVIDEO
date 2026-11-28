param([switch]$NoStash)
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Set-Location $root
$gitArgs = @('pull', '--rebase')
if (-not $NoStash) { $gitArgs += '--autostash' }
$gitArgs += @('origin', 'main')
$output = & git @gitArgs 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host ($output -join "`n") -ForegroundColor Red
  Write-Host 'Pull failed. Resolve conflicts, then run git rebase --continue or git rebase --abort.' -ForegroundColor Yellow
  exit 1
}
Write-Host ($output -join "`n")
Write-Host 'Contributor updates pulled.' -ForegroundColor Green
