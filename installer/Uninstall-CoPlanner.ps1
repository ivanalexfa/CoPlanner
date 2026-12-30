<#
.SYNOPSIS
    Desinstalador oficial para instalaciones portables de CoPlanner en Windows.
#>
param(
    [string]$AppDir = '',
    [switch]$RemoveData,
    [switch]$Silent
)

$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms

$DataDir = Join-Path $env:ProgramData 'CoPlanner'

function Test-IsAdmin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-IsAdmin)) {
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"")
    if ($AppDir) { $argList += @('-AppDir', "`"$AppDir`"") }
    if ($RemoveData) { $argList += '-RemoveData' }
    if ($Silent) { $argList += '-Silent' }
    try {
        $proc = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList -PassThru -Wait
        exit $proc.ExitCode
    } catch {
        exit 1
    }
}

if (-not $AppDir) {
    $parent = Split-Path -Parent $PSScriptRoot
    if ($parent -and (Test-Path -LiteralPath (Join-Path $parent 'server.js'))) {
        $AppDir = $parent
    } else {
        $AppDir = Join-Path $env:ProgramFiles 'CoPlanner'
    }
}

if (-not $Silent) {
    $confirm = [System.Windows.Forms.MessageBox]::Show(
        "Deseas desinstalar CoPlanner de:`r`n$AppDir ?",
        'Desinstalar CoPlanner',
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question
    )
    if ($confirm -ne [System.Windows.Forms.DialogResult]::Yes) {
        exit 0
    }

    if (Test-Path -LiteralPath $DataDir) {
        $wipe = [System.Windows.Forms.MessageBox]::Show(
            "Deseas eliminar tambien los datos de configuracion y archivos subidos en:`r`n$DataDir ?`r`n`r`nSelecciona NO para conservar tus datos.",
            'Datos de CoPlanner',
            [System.Windows.Forms.MessageBoxButtons]::YesNo,
            [System.Windows.Forms.MessageBoxIcon]::Warning
        )
        if ($wipe -eq [System.Windows.Forms.DialogResult]::Yes) {
            $RemoveData = $true
        }
    }
}

# 1. Ejecutar limpieza (detener servidor, quitar autostart, firewall y datos opcionales)
$cleanupScript = Join-Path $AppDir 'installer\uninstall-cleanup.ps1'
if (Test-Path -LiteralPath $cleanupScript) {
    $cleanupArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $cleanupScript, '-AppDir', $AppDir, '-DataDir', $DataDir)
    if ($RemoveData) { $cleanupArgs += '-RemoveData' }
    & powershell.exe @cleanupArgs | Out-Null
}

# 2. Quitar accesos directos
$links = @(
    (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\CoPlanner.lnk'),
    (Join-Path $env:PUBLIC 'Desktop\CoPlanner.lnk')
)
foreach ($lnk in $links) {
    if (Test-Path -LiteralPath $lnk) {
        Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue
    }
}

# 3. Quitar registro de desinstalacion
$uninstKey = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\CoPlanner'
if (Test-Path -LiteralPath $uninstKey) {
    Remove-Item -Path $uninstKey -Recurse -Force -ErrorAction SilentlyContinue
}

# 4. Programar eliminacion de AppDir (si este script corre dentro de AppDir)
if ($AppDir -and (Test-Path -LiteralPath $AppDir)) {
    $safeDir = $AppDir.TrimEnd('\')
    if ($safeDir -and $safeDir -ne 'C:\' -and $safeDir -ne $env:ProgramFiles) {
        Start-Process -FilePath 'cmd.exe' -WindowStyle Hidden -ArgumentList "/c timeout /t 2 /nobreak >nul & rmdir /s /q `"$safeDir`"" | Out-Null
    }
}

if (-not $Silent) {
    [void][System.Windows.Forms.MessageBox]::Show(
        'CoPlanner se desinstalo correctamente.',
        'CoPlanner',
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Information
    )
}

exit 0
