param(
  [switch]$Quiet,
  [switch]$NoPull
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Set-Location $root
$logDir = Join-Path $root 'storage\logs'
$runDir = Join-Path $root 'storage\run'
New-Item -ItemType Directory -Force -Path $logDir, $runDir | Out-Null
$logFile = Join-Path $logDir 'github-sync.log'
$lockFile = Join-Path $runDir 'github-sync.lock'

function Write-Log([string]$Message) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $Message"
  Add-Content -Path $logFile -Value $line -Encoding utf8
  if (-not $Quiet) { Write-Host $line }
}

# External git writes progress to stderr even on success. Keep that from becoming a
# terminating PowerShell error while still exposing the exit code and combined output.
function Invoke-Git {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$GitArgs)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $raw = & git @GitArgs 2>&1
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
  $text = @()
  foreach ($item in @($raw)) {
    if ($null -ne $item) { $text += ([string]$item) }
  }
  return [pscustomobject]@{ Code = [int]$code; Output = $text }
}

$lock = $null
try {
  $lock = [System.IO.File]::Open($lockFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
} catch {
  if (-not $Quiet) { Write-Host 'Another auto-sync is already running.' }
  exit 0
}

try {
  if (-not (Test-Path (Join-Path $root '.git'))) { throw 'This folder is not a Git repository.' }
  $remote = Invoke-Git remote get-url origin
  if ($remote.Code -ne 0 -or -not ($remote.Output -join '')) { throw 'Git remote "origin" is not configured.' }
  $branchResult = Invoke-Git branch --show-current
  $branch = ($branchResult.Output -join '').Trim()
  if ([string]::IsNullOrWhiteSpace($branch)) { throw 'The repository has no checked-out branch.' }
  if ($branch -ne 'main') { throw "Auto-sync expects branch main, but the current branch is $branch." }

  Write-Log 'fetching origin/main'
  $fetch = Invoke-Git fetch origin --prune
  if ($fetch.Code -ne 0) { throw ("git fetch failed: " + ($fetch.Output -join ' ')) }

  $status = Invoke-Git status --porcelain
  if ($status.Output.Count -gt 0) {
    $add = Invoke-Git add -A
    if ($add.Code -ne 0) { throw ("git add failed: " + ($add.Output -join ' ')) }
    $staged = (Invoke-Git diff --cached --name-only).Output
    $protected = @(
      '(^|/)\.env(\.bak-.*)?$',
      '(^|/)server/livekit\.yaml$',
      '(^|/)storage/install-credentials\.txt$',
      '(^|/)bin/livekit-server\.exe$',
      '(^|/)node_modules/',
      '(^|/)frontend/node_modules/',
      '(^|/)assets/',
      '(^|/)storage/(logs|run|screenshots|uploads|recordings)/'
    )
    $bad = @()
    foreach ($path in $staged) {
      $normalized = $path -replace '\\', '/'
      foreach ($pattern in $protected) {
        if ($normalized -match $pattern) { $bad += $normalized; break }
      }
    }
    if ($bad.Count -gt 0) {
      Invoke-Git reset | Out-Null
      throw ("Refusing to commit protected paths: " + ($bad -join ', '))
    }
    $message = 'Auto-sync: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
    $commit = Invoke-Git commit -m $message
    if ($commit.Code -ne 0) { throw ("git commit failed: " + ($commit.Output -join ' ')) }
    Write-Log "committed local changes: $message"
  }

  if (-not $NoPull) {
    $pull = Invoke-Git pull --rebase --autostash origin main
    if ($pull.Code -ne 0) {
      Invoke-Git rebase --abort | Out-Null
      throw ("git pull --rebase failed (local commit kept, nothing pushed): " + ($pull.Output -join ' '))
    }
    Write-Log 'pulled contributor updates from origin/main'
  }

  $aheadResult = Invoke-Git rev-list --count 'origin/main..HEAD'
  $ahead = 0
  if ($aheadResult.Code -eq 0 -and $aheadResult.Output.Count -gt 0) {
    [int]::TryParse(($aheadResult.Output -join '').Trim(), [ref]$ahead) | Out-Null
  }
  if ($ahead -gt 0) {
    Write-Log "pushing $ahead local commit(s) to origin/main"
    $push = Invoke-Git push origin main
    if ($push.Code -ne 0) { throw ("git push failed: " + ($push.Output -join ' ')) }
    Write-Log 'push complete'
  } else {
    Write-Log 'already up to date; nothing to push'
  }
  exit 0
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  if (-not $Quiet) { Write-Host ("Auto-sync failed: " + $_.Exception.Message) -ForegroundColor Yellow }
  exit 1
} finally {
  if ($lock) { $lock.Dispose() }
  Remove-Item $lockFile -Force -ErrorAction SilentlyContinue
}
