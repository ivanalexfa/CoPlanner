<#
.SYNOPSIS
    Activa, desactiva o consulta el inicio automatico de CoPlanner al entrar a Windows.
#>
param(
    [switch]$Enable,
    [switch]$Disable,
    [switch]$Status,
    [string]$AppDir = ""
)

$ErrorActionPreference = 'Stop'
$TaskName = 'CoPlanner'

if (-not $AppDir) {
    $AppDir = Split-Path -Parent $PSScriptRoot
}
$vbsPath = Join-Path $PSScriptRoot 'launch-tray.vbs'

if ($Enable) {
    if (-not (Test-Path -LiteralPath $vbsPath)) {
        Write-Error "No se encontro launch-tray.vbs en: $vbsPath"
        exit 1
    }
    $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $action = New-ScheduledTaskAction -Execute $wscript `
        -Argument "`"$vbsPath`" -Background" `
        -WorkingDirectory $AppDir
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $settings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -StartWhenAvailable
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
        -Description 'Inicia el servidor local/LAN de CoPlanner en segundo plano con icono en la bandeja del sistema.' `
        -Force | Out-Null
    Write-Output "OK: Inicio automatico activado (tarea '$TaskName')."
    exit 0
}

if ($Disable) {
    $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($existing) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Output "OK: Inicio automatico desactivado."
    } else {
        Write-Output "OK: El inicio automatico no estaba activado."
    }
    exit 0
}

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task) {
    Write-Output "Enabled ($($task.State))"
    exit 0
} else {
    Write-Output "Disabled"
    exit 1
}
