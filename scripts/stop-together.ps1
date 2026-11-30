$ErrorActionPreference = 'Continue'

$AppDir = Split-Path $PSScriptRoot -Parent
$Port = 4320
$BaseUrl = "http://127.0.0.1:$Port"
$PidFile = Join-Path $AppDir '.runtime\server.pid'

try {
  Invoke-RestMethod -Uri "$BaseUrl/api/shutdown" -Method Post -ContentType 'application/json' -Body '{}' -TimeoutSec 3 | Out-Null
  Start-Sleep -Milliseconds 600
} catch {
  # Server may already be stopped
}

if (Test-Path $PidFile) {
  $rawPid = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($rawPid -match '^\d+$') {
    $proc = Get-Process -Id ([int]$rawPid) -ErrorAction SilentlyContinue
    if ($proc) {
      Stop-Process -Id ([int]$rawPid) -Force -ErrorAction SilentlyContinue
    }
  }
  Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
}

$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  Stop-Process -Id $listener.OwningProcess -Force -ErrorAction SilentlyContinue
}

Write-Host "Antigravity Together stopped cleanly."
