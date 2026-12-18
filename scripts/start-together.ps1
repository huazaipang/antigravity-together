param(
  [switch]$WithPet,
  [switch]$NoHostDiscovery,
  [switch]$WebOnly
)

$ErrorActionPreference = 'Stop'

$AppDir = Split-Path $PSScriptRoot -Parent
$Port = 4320
$BaseUrl = "http://127.0.0.1:$Port"
$HealthUrl = "$BaseUrl/api/health"
$RuntimeDir = Join-Path $AppDir '.runtime'
$PidFile = Join-Path $RuntimeDir 'server.pid'
$LogOut = Join-Path $RuntimeDir 'server.out.log'
$LogErr = Join-Path $RuntimeDir 'server.err.log'
$ProfileDir = Join-Path $RuntimeDir 'app-profile'

function Get-LatestSourceTime {
  $targets = @()
  foreach ($rel in @('server', 'src', 'shared')) {
    $dir = Join-Path $AppDir $rel
    if (Test-Path $dir) {
      $targets += Get-ChildItem -Path $dir -Recurse -File -ErrorAction SilentlyContinue
    }
  }
  if ($targets.Count -eq 0) { return [datetime]::MinValue }
  return ($targets | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime
}

$DistIndex = Join-Path $AppDir 'dist\index.html'
$needsBuild = -not (Test-Path $DistIndex)
if (-not $needsBuild) {
  $distTime = (Get-Item $DistIndex).LastWriteTime
  $srcTime = Get-LatestSourceTime
  if ($srcTime -gt $distTime) {
    $needsBuild = $true
  }
}

if ($needsBuild) {
  Push-Location $AppDir
  try {
    & pnpm build | Out-Null
  } finally {
    Pop-Location
  }
}

$ElectronExe = Join-Path $AppDir 'node_modules\electron\dist\electron.exe'
$DesktopEntry = Join-Path $AppDir 'desktop-app\main.cjs'

if (-not $WebOnly -and (Test-Path $ElectronExe) -and (Test-Path $DesktopEntry)) {
  if ($NoHostDiscovery) {
    $env:TOGETHER_NO_HOST_DISCOVERY = '1'
  }
  Start-Process -FilePath $ElectronExe -ArgumentList @("`"$DesktopEntry`"") -WorkingDirectory $AppDir -WindowStyle Normal
  exit 0
}

function Test-ServerReady {
  try {
    $res = Invoke-RestMethod -Uri $HealthUrl -Method Get -TimeoutSec 2
    return [bool]$res.ok
  } catch {
    return $false
  }
}

if (-not (Test-ServerReady)) {
  if (-not (Test-Path $RuntimeDir)) {
    New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null
  }

  $NodeExe = (Get-Command node -ErrorAction Stop).Source
  $TsxCli = Join-Path $AppDir 'node_modules\tsx\dist\cli.mjs'
  $ServerEntry = Join-Path $AppDir 'server\index.ts'
  $ServerArgs = @("`"$TsxCli`"", "`"$ServerEntry`"")
  if ($NoHostDiscovery) {
    $ServerArgs += '--no-host-discovery'
  }

  $Proc = Start-Process -FilePath $NodeExe `
    -ArgumentList $ServerArgs `
    -WorkingDirectory $AppDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $LogOut `
    -RedirectStandardError $LogErr `
    -PassThru

  Set-Content -Path $PidFile -Value $Proc.Id -Encoding ASCII

  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 400
    if (Test-ServerReady) {
      $ready = $true
      break
    }
  }

  if (-not $ready) {
    throw "Antigravity Together server startup timeout. Check $LogErr"
  }
}

if ($WithPet) {
  try {
    Invoke-RestMethod -Uri "$BaseUrl/api/pet/launch" -Method Post -ContentType 'application/json' -Body '{}' -TimeoutSec 5 | Out-Null
  } catch {
    # Ignore if Electron launch fails
  }
}

$Browsers = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
)
$BrowserExe = $Browsers | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($BrowserExe) {
  Start-Process -FilePath $BrowserExe -ArgumentList @(
    "--app=$BaseUrl",
    "--user-data-dir=$ProfileDir",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1420,900"
  )
} else {
  Start-Process $BaseUrl
}
