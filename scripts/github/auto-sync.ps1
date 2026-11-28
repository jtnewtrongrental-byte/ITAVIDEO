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

$lock = $null
try {
  $lock = [System.IO.File]::Open($lockFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
} catch {
  if (-not $Quiet) { Write-Host 'Another auto-sync is already running.' }
  exit 0
}

try {
  if (-not (Test-Path (Join-Path $root '.git'))) { throw 'This folder is not a Git repository.' }
  $remote = & git remote get-url origin 2>$null
  if (-not $remote) { throw 'Git remote "origin" is not configured.' }
  $branch = (& git branch --show-current).Trim()
  if ([string]::IsNullOrWhiteSpace($branch)) { throw 'The repository has no checked-out branch.' }
  if ($branch -ne 'main') { throw "Auto-sync expects branch main, but the current branch is $branch." }

  Write-Log 'fetching origin/main'
  $fetch = & git fetch origin --prune 2>&1
  if ($LASTEXITCODE -ne 0) { throw ("git fetch failed: " + ($fetch -join ' ')) }

  $status = & git status --porcelain
  if ($status) {
    & git add -A
    $staged = @(& git diff --cached --name-only)
    $protected = @(
      '(^|/)\.env$',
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
      & git reset | Out-Null
      throw ("Refusing to commit protected paths: " + ($bad -join ', '))
    }
    $message = 'Auto-sync: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
    $commit = & git commit -m $message 2>&1
    if ($LASTEXITCODE -ne 0) { throw ("git commit failed: " + ($commit -join ' ')) }
    Write-Log "committed local changes: $message"
  }

  if (-not $NoPull) {
    $pull = & git pull --rebase --autostash origin main 2>&1
    if ($LASTEXITCODE -ne 0) {
      & git rebase --abort 2>$null | Out-Null
      throw ("git pull --rebase failed (local commit kept, nothing pushed): " + ($pull -join ' '))
    }
    Write-Log 'pulled contributor updates from origin/main'
  }

  $ahead = [int]((& git rev-list --count 'origin/main..HEAD').Trim())
  if ($ahead -gt 0) {
    Write-Log "pushing $ahead local commit(s) to origin/main"
    $push = & git push origin main 2>&1
    if ($LASTEXITCODE -ne 0) { throw ("git push failed: " + ($push -join ' ')) }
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
