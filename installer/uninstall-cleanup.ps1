<#
.SYNOPSIS
    Limpia la rutina persistente, reglas de Firewall y opcionalmente los datos de CoPlanner al desinstalar.
#>
param(
    [string]$AppDir = '',
    [string]$DataDir = (Join-Path $env:ProgramData 'CoPlanner'),
    [switch]$RemoveData
)

$ErrorActionPreference = 'SilentlyContinue'

if (-not $AppDir) {
    $AppDir = Split-Path -Parent $PSScriptRoot
}

$stopScript = Join-Path $AppDir 'runtime\stop-coplanner.ps1'
if (Test-Path -LiteralPath $stopScript) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stopScript -DataDir $DataDir | Out-Null
}

$autostartScript = Join-Path $AppDir 'runtime\autostart.ps1'
if (Test-Path -LiteralPath $autostartScript) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $autostartScript -Disable -AppDir $AppDir | Out-Null
} else {
    Unregister-ScheduledTask -TaskName 'CoPlanner' -Confirm:$false -ErrorAction SilentlyContinue
}

Get-NetFirewallRule | Where-Object { $_.DisplayName -like 'CoPlanner *' } | Remove-NetFirewallRule -ErrorAction SilentlyContinue

if ($RemoveData -and (Test-Path -LiteralPath $DataDir)) {
    Remove-Item -LiteralPath $DataDir -Recurse -Force -ErrorAction SilentlyContinue
}

exit 0
