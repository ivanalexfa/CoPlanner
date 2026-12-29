<#
.SYNOPSIS
    Detiene ordenadamente el icono de bandeja y el servidor Node.js de CoPlanner.
#>
param(
    [string]$DataDir = (Join-Path $env:ProgramData 'CoPlanner')
)

$ErrorActionPreference = 'SilentlyContinue'

$signalPath = Join-Path $DataDir 'stop.signal'
$statusPath = Join-Path $DataDir 'runtime-status.json'

if (Test-Path -LiteralPath $DataDir) {
    New-Item -ItemType File -Path $signalPath -Force | Out-Null
    $deadline = (Get-Date).AddSeconds(4)
    while ((Get-Date) -lt $deadline) {
        if (-not (Test-Path -LiteralPath $statusPath)) {
            break
        }
        Start-Sleep -Milliseconds 250
    }
}

$currentPid = $PID
$targets = Get-CimInstance Win32_Process | Where-Object {
    $_.ProcessId -ne $currentPid -and $_.CommandLine -and (
        ($_.Name -match '^powershell(\.exe)?$' -and $_.CommandLine -match 'CoPlanner\\runtime\\tray\.ps1') -or
        ($_.Name -match '^node(\.exe)?$' -and ($_.CommandLine -match 'lan-server\.mjs' -or $_.CommandLine -match 'CoPlanner\\server\.js'))
    )
}

foreach ($proc in $targets) {
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
}

Remove-Item -LiteralPath $signalPath -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $statusPath -Force -ErrorAction SilentlyContinue
exit 0
