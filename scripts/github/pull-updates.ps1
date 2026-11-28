param([switch]$NoStash)
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Set-Location $root
$gitArgs = @('pull', '--rebase')
if (-not $NoStash) { $gitArgs += '--autostash' }
$gitArgs += @('origin', 'main')
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  $raw = & git @gitArgs 2>&1
  $code = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $previous
}
$output = @()
foreach ($item in @($raw)) { if ($null -ne $item) { $output += ([string]$item) } }
if ($code -ne 0) {
  Write-Host ($output -join "`n") -ForegroundColor Red
  Write-Host 'Pull failed. Resolve conflicts, then run git rebase --continue or git rebase --abort.' -ForegroundColor Yellow
  exit 1
}
Write-Host ($output -join "`n")
Write-Host 'Contributor updates pulled.' -ForegroundColor Green
exit 0
