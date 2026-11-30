$ErrorActionPreference = 'Stop'

$AppDir = Split-Path $PSScriptRoot -Parent
$ElectronExe = Join-Path $AppDir 'node_modules\electron\dist\electron.exe'
$DesktopEntry = Join-Path $AppDir 'desktop-app\main.cjs'
$IconPath = Join-Path $AppDir 'assets\together.ico'
$Desktop = [Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $Desktop 'Antigravity Together.lnk'

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
if (Test-Path $ElectronExe) {
  $Shortcut.TargetPath = $ElectronExe
  $Shortcut.Arguments = "`"$DesktopEntry`""
} else {
  $TargetVbs = Join-Path $AppDir '启动-Antigravity-Together.vbs'
  $Shortcut.TargetPath = 'wscript.exe'
  $Shortcut.Arguments = "`"$TargetVbs`""
}
$Shortcut.WorkingDirectory = $AppDir
$Shortcut.Description = 'Antigravity Together — 磁贴皮肤 · 星语桌宠 · 能力工作台'
if (Test-Path $IconPath) {
  $Shortcut.IconLocation = $IconPath
}
$Shortcut.Save()

Write-Host "Created desktop shortcut: $ShortcutPath"
