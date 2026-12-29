<#
.SYNOPSIS
  Starts the Everlain Self-Hosted Server (Web + API same-origin) on Windows
  and creates a daily local backup of the SQLite databases before starting.
#>
param(
  [string]$DataDir = "$PSScriptRoot\..\..\data",
  [int]$Port = 3001,
  [string]$HostAddr = "127.0.0.1"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path "$PSScriptRoot\..\.."
$ResolvedData = [System.IO.Path]::GetFullPath($DataDir)
$BackupDir = Join-Path $ResolvedData "backups"

New-Item -ItemType Directory -Force -Path $ResolvedData | Out-Null
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

# Daily SQLite backup before startup (non-destructive)
$Stamp = Get-Date -Format "yyyyMMdd"
foreach ($db in @("everlain-auth.db", "everlain-sync.db", "everlain-github-broker.db")) {
  $src = Join-Path $ResolvedData $db
  $dst = Join-Path $BackupDir "$Stamp-$db"
  if ((Test-Path $src) -and -not (Test-Path $dst)) {
    Copy-Item -Path $src -Destination $dst -Force
    Write-Host "[everlain] Backup creado: $dst"
  }
}

$env:HOST = $HostAddr
$env:PORT = "$Port"
$env:EVERLAIN_DATA_DIR = $ResolvedData
$env:EVERLAIN_SYNC_BACKEND = "sqlite"
$env:SECURE_COOKIES = "false"

Set-Location $RepoRoot
Write-Host "[everlain] Iniciando servidor propio en http://${HostAddr}:${Port} ..."
npm run start --workspace=@everlain/api
