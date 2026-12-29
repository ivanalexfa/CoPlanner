<#
.SYNOPSIS
    Host persistente de CoPlanner en la bandeja del sistema de Windows (.NET NotifyIcon).
    Supervisa el servidor Node.js oculto (sin ventana CMD) con autorrecuperacion y menu completo.
#>
param(
    [switch]$Background,
    [switch]$NoBrowser,
    [string]$AppDir = '',
    [string]$DataDir = (Join-Path $env:ProgramData 'CoPlanner')
)

$ErrorActionPreference = 'SilentlyContinue'

if (-not $AppDir) {
    $AppDir = Split-Path -Parent $PSScriptRoot
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$LogsDir = Join-Path $DataDir 'logs'
$LogFile = Join-Path $LogsDir 'coplanner.log'
$PrevLogFile = Join-Path $LogsDir 'coplanner.prev.log'
$StatusFile = Join-Path $DataDir 'runtime-status.json'
$StopSignalFile = Join-Path $DataDir 'stop.signal'
$IconFile = Join-Path $AppDir 'assets\coplanner.ico'
$AutostartScript = Join-Path $PSScriptRoot 'autostart.ps1'

New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null

function Get-RuntimeStatus {
    if (-not (Test-Path -LiteralPath $StatusFile)) { return $null }
    try {
        $raw = Get-Content -LiteralPath $StatusFile -Raw -ErrorAction Stop
        return ($raw | ConvertFrom-Json)
    } catch {
        return $null
    }
}

function Get-AppUrl {
    $st = Get-RuntimeStatus
    if ($st -and $st.lanUrl) { return [string]$st.lanUrl }
    if ($st -and $st.mainUrl) { return [string]$st.mainUrl }
    if ($st -and $st.localUrl) { return [string]$st.localUrl }
    return 'http://127.0.0.1:3000'
}

function Get-LocalHealthUrl {
    $st = Get-RuntimeStatus
    if ($st -and $st.healthPort) { return "http://127.0.0.1:$($st.healthPort)/api/health" }
    return 'http://127.0.0.1:3000/api/health'
}

function Get-LocalSetupCheckUrl {
    $st = Get-RuntimeStatus
    if ($st -and $st.healthPort) { return "http://127.0.0.1:$($st.healthPort)/api/setup" }
    return 'http://127.0.0.1:3000/api/setup'
}

function Find-NodeExe {
    $cmd = Get-Command 'node.exe' -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { return $cmd.Source }
    $candidates = @(
        (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe')
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    return $null
}

# --- Instancia unica ---------------------------------------------------------------
$mutexCreated = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\CoPlannerTrayMutex', [ref]$mutexCreated)
if (-not $mutexCreated) {
    if (-not $Background -and -not $NoBrowser) {
        $existingUrl = Get-AppUrl
        Start-Process $existingUrl
    }
    exit 0
}

# --- Registro local ----------------------------------------------------------------
function Rotate-LogFile {
    if (Test-Path -LiteralPath $LogFile) {
        try {
            if (Test-Path -LiteralPath $PrevLogFile) {
                Remove-Item -LiteralPath $PrevLogFile -Force
            }
            Move-Item -LiteralPath $LogFile -Destination $PrevLogFile -Force
        } catch {
            # si esta bloqueado, continuar agregando
        }
    }
}

$script:LogWriterLock = New-Object object
function Write-TrayLog([string]$Line) {
    if (-not $Line) { return }
    $stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    [System.Threading.Monitor]::Enter($script:LogWriterLock)
    try {
        [System.IO.File]::AppendAllText($LogFile, "[$stamp] $Line`r`n", [System.Text.Encoding]::UTF8)
    } catch {
        # ignorar errores de I/O puntuales
    } finally {
        [System.Threading.Monitor]::Exit($script:LogWriterLock)
    }
}

function Test-AutostartEnabled {
    $task = Get-ScheduledTask -TaskName 'CoPlanner' -ErrorAction SilentlyContinue
    return ($null -ne $task)
}

function Test-ServerHealthy {
    try {
        $res = Invoke-RestMethod -Uri (Get-LocalHealthUrl) -TimeoutSec 2 -ErrorAction Stop
        return ($res -and $res.ok -eq $true)
    } catch {
        return $false
    }
}

function Open-CoPlannerInBrowser {
    $url = Get-AppUrl
    $openUrl = $url
    try {
        $setup = Invoke-RestMethod -Uri (Get-LocalSetupCheckUrl) -TimeoutSec 2 -ErrorAction Stop
        if ($setup -and $setup.needsSetup -eq $true) {
            $openUrl = "$url/setup"
        }
    } catch {
        # abrir la URL principal
    }
    Start-Process $openUrl
}

# --- Estado de supervision ---------------------------------------------------------
$script:NodeExe = Find-NodeExe
$script:ServerProc = $null
$script:Stopping = $false
$script:Restarting = $false
$script:ServerReady = $false
$script:InitialOpenPending = (-not $Background -and -not $NoBrowser)
$script:ErrorState = $false
$script:DbErrorState = $false
$script:RestartTimes = New-Object System.Collections.Generic.List[datetime]
$script:NextRetryAt = [datetime]::MinValue
$script:PendingRestart = $false
$script:StdoutEventSub = $null
$script:StderrEventSub = $null

function Stop-ServerProcess {
    if (Test-Path -LiteralPath $DataDir) {
        New-Item -ItemType File -Path $StopSignalFile -Force | Out-Null
    }
    if ($script:ServerProc -and -not $script:ServerProc.HasExited) {
        $script:ServerProc.WaitForExit(3500) | Out-Null
    }
    if ($script:ServerProc -and -not $script:ServerProc.HasExited) {
        try {
            $procId = $script:ServerProc.Id
            & taskkill.exe /PID $procId /T /F 2>$null | Out-Null
        } catch {
            try { $script:ServerProc.Kill() } catch {}
        }
    }
    if ($script:StdoutEventSub) {
        Unregister-Event -SourceIdentifier $script:StdoutEventSub.Name -ErrorAction SilentlyContinue
        $script:StdoutEventSub = $null
    }
    if ($script:StderrEventSub) {
        Unregister-Event -SourceIdentifier $script:StderrEventSub.Name -ErrorAction SilentlyContinue
        $script:StderrEventSub = $null
    }
    $script:ServerProc = $null
    $script:ServerReady = $false
    Remove-Item -LiteralPath $StopSignalFile -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $StatusFile -Force -ErrorAction SilentlyContinue
}

function Start-ServerProcess([switch]$SkipRotate) {
    if (-not $script:NodeExe) {
        $script:ErrorState = $true
        Write-TrayLog '[ERROR] No se encontro Node.js (node.exe) en este equipo.'
        Update-TrayUI
        return
    }

    if (-not $SkipRotate) { Rotate-LogFile }
    Remove-Item -LiteralPath $StopSignalFile -Force -ErrorAction SilentlyContinue

    $script:ErrorState = $false
    $script:DbErrorState = $false
    $script:ServerReady = $false
    $script:PendingRestart = $false

    $env:COPLANNER_DATA_DIR = $DataDir

    # Ejecutar migraciones silenciosamente antes de iniciar el servidor
    $migrateScript = Join-Path $AppDir 'scripts\db-migrate.mjs'
    if (Test-Path -LiteralPath $migrateScript) {
        try {
            $migPsi = New-Object System.Diagnostics.ProcessStartInfo
            $migPsi.FileName = $script:NodeExe
            $migPsi.Arguments = "`"$migrateScript`""
            $migPsi.WorkingDirectory = $AppDir
            $migPsi.CreateNoWindow = $true
            $migPsi.UseShellExecute = $false
            $migPsi.RedirectStandardOutput = $true
            $migPsi.RedirectStandardError = $true
            $migPsi.EnvironmentVariables['COPLANNER_DATA_DIR'] = $DataDir
            $migProc = [System.Diagnostics.Process]::Start($migPsi)
            $migOut = $migProc.StandardOutput.ReadToEnd()
            $migErr = $migProc.StandardError.ReadToEnd()
            $migProc.WaitForExit(30000) | Out-Null
            if ($migOut) { Write-TrayLog $migOut.Trim() }
            if ($migErr) { Write-TrayLog $migErr.Trim() }
            if ($migProc.HasExited -and $migProc.ExitCode -ne 0) {
                $script:ErrorState = $true
                $script:DbErrorState = $true
                Write-TrayLog "[ERROR] No se pudo conectar o migrar PostgreSQL (codigo $($migProc.ExitCode)). Servidor detenido hasta corregir la configuracion."
                if ($notifyIcon) {
                    $notifyIcon.ShowBalloonTip(6000, 'CoPlanner · Error de PostgreSQL', 'No se pudo conectar a PostgreSQL. Revisa el registro o vuelve a ejecutar el instalador.', [System.Windows.Forms.ToolTipIcon]::Error)
                }
                Update-TrayUI
                return
            }
        } catch {
            Write-TrayLog "[AVISO] Migracion previa no pudo ejecutarse: $($_.Exception.Message)"
        }
    }

    $serverScript = Join-Path $AppDir 'scripts\lan-server.mjs'
    if (-not (Test-Path -LiteralPath $serverScript)) {
        $script:ErrorState = $true
        Write-TrayLog "[ERROR] No se encontro $serverScript"
        Update-TrayUI
        return
    }

    Write-TrayLog "Iniciando CoPlanner desde $AppDir (datos: $DataDir)..."
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $script:NodeExe
    $psi.Arguments = "`"$serverScript`""
    $psi.WorkingDirectory = $AppDir
    $psi.CreateNoWindow = $true
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.EnvironmentVariables['COPLANNER_DATA_DIR'] = $DataDir

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    $proc.EnableRaisingEvents = $true

    $outLog = $LogFile
    $script:StdoutEventSub = Register-ObjectEvent -InputObject $proc -EventName 'OutputDataReceived' -MessageData $outLog -Action {
        if ($EventArgs.Data) {
            $ts = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
            try { [System.IO.File]::AppendAllText($Event.MessageData, "[$ts] $($EventArgs.Data)`r`n", [System.Text.Encoding]::UTF8) } catch {}
        }
    }
    $script:StderrEventSub = Register-ObjectEvent -InputObject $proc -EventName 'ErrorDataReceived' -MessageData $outLog -Action {
        if ($EventArgs.Data) {
            $ts = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
            try { [System.IO.File]::AppendAllText($Event.MessageData, "[$ts] [ERR] $($EventArgs.Data)`r`n", [System.Text.Encoding]::UTF8) } catch {}
        }
    }

    try {
        [void]$proc.Start()
        $proc.BeginOutputReadLine()
        $proc.BeginErrorReadLine()
        $script:ServerProc = $proc
    } catch {
        $script:ErrorState = $true
        Write-TrayLog "[ERROR] No se pudo iniciar Node.js: $($_.Exception.Message)"
    }
    Update-TrayUI
}

# --- Interfaz de bandeja -----------------------------------------------------------
$notifyIcon = New-Object System.Windows.Forms.NotifyIcon
if (Test-Path -LiteralPath $IconFile) {
    $notifyIcon.Icon = New-Object System.Drawing.Icon($IconFile)
} else {
    $notifyIcon.Icon = [System.Drawing.SystemIcons]::Application
}
$notifyIcon.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemStatus = New-Object System.Windows.Forms.ToolStripMenuItem 'CoPlanner · Iniciando…'
$itemStatus.Enabled = $false

$itemOpen = New-Object System.Windows.Forms.ToolStripMenuItem 'Abrir CoPlanner'
$itemOpen.Font = New-Object System.Drawing.Font($itemOpen.Font, [System.Drawing.FontStyle]::Bold)

$itemCopy = New-Object System.Windows.Forms.ToolStripMenuItem 'Copiar dirección LAN'
$itemRestart = New-Object System.Windows.Forms.ToolStripMenuItem 'Reiniciar servidor'
$itemLog = New-Object System.Windows.Forms.ToolStripMenuItem 'Ver registro (logs)'

$itemAutostart = New-Object System.Windows.Forms.ToolStripMenuItem 'Inicio automático con Windows'
$itemAutostart.CheckOnClick = $false
$itemAutostart.Checked = Test-AutostartEnabled

$itemQuit = New-Object System.Windows.Forms.ToolStripMenuItem 'Detener y salir'

[void]$menu.Items.Add($itemStatus)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($itemOpen)
[void]$menu.Items.Add($itemCopy)
[void]$menu.Items.Add($itemRestart)
[void]$menu.Items.Add($itemLog)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($itemAutostart)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($itemQuit)

$notifyIcon.ContextMenuStrip = $menu

function Update-TrayUI {
    $url = Get-AppUrl
    if ($script:DbErrorState) {
        $itemStatus.Text = 'CoPlanner · Error de PostgreSQL (ver registro)'
        $notifyIcon.Text = 'CoPlanner · Error de PostgreSQL'
    } elseif ($script:ErrorState) {
        $itemStatus.Text = 'CoPlanner · Error (ver registro)'
        $notifyIcon.Text = 'CoPlanner · Error'
    } elseif ($script:ServerReady) {
        $itemStatus.Text = 'CoPlanner · En ejecución'
        $tip = "CoPlanner · $url"
        if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
        $notifyIcon.Text = $tip
    } elseif ($script:PendingRestart) {
        $itemStatus.Text = 'CoPlanner · Reintentando…'
        $notifyIcon.Text = 'CoPlanner · Reintentando…'
    } else {
        $itemStatus.Text = 'CoPlanner · Iniciando…'
        $notifyIcon.Text = 'CoPlanner · Iniciando…'
    }
    $itemAutostart.Checked = Test-AutostartEnabled
}

$itemOpen.Add_Click({ Open-CoPlannerInBrowser })
$notifyIcon.Add_DoubleClick({ Open-CoPlannerInBrowser })

$itemCopy.Add_Click({
    $st = Get-RuntimeStatus
    $copyUrl = if ($st -and $st.lanUrl) {
        [string]$st.lanUrl
    } elseif ($st -and $st.mainUrl) {
        [string]$st.mainUrl
    } elseif ($st -and $st.localUrl) {
        [string]$st.localUrl
    } else {
        'http://127.0.0.1:3000'
    }
    try {
        [System.Windows.Forms.Clipboard]::SetText($copyUrl)
        $notifyIcon.ShowBalloonTip(2500, 'CoPlanner', "Dirección copiada: $copyUrl", [System.Windows.Forms.ToolTipIcon]::Info)
    } catch {
        Write-TrayLog "[AVISO] No se pudo copiar al portapapeles: $($_.Exception.Message)"
    }
})

$itemRestart.Add_Click({
    $script:Restarting = $true
    $script:ErrorState = $false
    $script:DbErrorState = $false
    $script:RestartTimes.Clear()
    $script:PendingRestart = $false
    $itemStatus.Text = 'CoPlanner · Reiniciando…'
    $notifyIcon.Text = 'CoPlanner · Reiniciando…'
    Write-TrayLog '[INFO] Reinicio manual solicitado desde la bandeja.'
    Stop-ServerProcess
    $script:Restarting = $false
    Start-ServerProcess -SkipRotate
})

$itemLog.Add_Click({
    if (-not (Test-Path -LiteralPath $LogFile)) {
        Write-TrayLog 'Registro inicializado.'
    }
    Start-Process $LogFile
})

$itemAutostart.Add_Click({
    $enabled = Test-AutostartEnabled
    if ($enabled) {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $AutostartScript -Disable -AppDir $AppDir | Out-Null
        $itemAutostart.Checked = $false
        $notifyIcon.ShowBalloonTip(2500, 'CoPlanner', 'Inicio automático desactivado.', [System.Windows.Forms.ToolTipIcon]::Info)
    } else {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $AutostartScript -Enable -AppDir $AppDir | Out-Null
        $itemAutostart.Checked = $true
        $notifyIcon.ShowBalloonTip(2500, 'CoPlanner', 'Inicio automático activado.', [System.Windows.Forms.ToolTipIcon]::Info)
    }
})

$itemQuit.Add_Click({
    $confirm = [System.Windows.Forms.MessageBox]::Show(
        "¿Detener el servidor de CoPlanner?`r`nLos demás usuarios de la red local perderán acceso hasta que vuelva a iniciarse.",
        'CoPlanner',
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question
    )
    if ($confirm -ne [System.Windows.Forms.DialogResult]::Yes) { return }
    $script:Stopping = $true
    $timer.Stop()
    Write-TrayLog '[INFO] Apagado solicitado desde la bandeja.'
    Stop-ServerProcess
    $notifyIcon.Visible = $false
    $notifyIcon.Dispose()
    $mutex.ReleaseMutex() | Out-Null
    $mutex.Dispose()
    [System.Windows.Forms.Application]::Exit()
})

# --- Timer de supervision y autorrecuperacion --------------------------------------
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
    if ($script:Stopping -or $script:Restarting) { return }

    if ($script:PendingRestart) {
        if ((Get-Date) -ge $script:NextRetryAt) {
            Start-ServerProcess -SkipRotate
        }
        return
    }

    if ($script:ErrorState) { return }

    $procExited = ($null -eq $script:ServerProc) -or $script:ServerProc.HasExited
    if ($procExited) {
        $script:ServerReady = $false
        $now = Get-Date
        $cutoff = $now.AddMinutes(-5)
        for ($i = $script:RestartTimes.Count - 1; $i -ge 0; $i--) {
            if ($script:RestartTimes[$i] -lt $cutoff) { $script:RestartTimes.RemoveAt($i) }
        }

        if ($script:RestartTimes.Count -ge 5) {
            $script:ErrorState = $true
            Write-TrayLog '[ERROR] El servidor se detuvo 5 veces en menos de 5 minutos. Autorrecuperacion pausada.'
            $notifyIcon.ShowBalloonTip(5000, 'CoPlanner · Error', 'El servidor falló repetidamente. Revisa el registro desde el menú.', [System.Windows.Forms.ToolTipIcon]::Error)
            Update-TrayUI
            return
        }

        $script:RestartTimes.Add($now)
        $backoffSec = switch ($script:RestartTimes.Count) {
            1 { 2 }
            2 { 5 }
            default { 10 }
        }
        $script:NextRetryAt = $now.AddSeconds($backoffSec)
        $script:PendingRestart = $true
        Write-TrayLog "[AVISO] El servidor se detuvo inesperadamente. Reintentando en ${backoffSec}s (intento $($script:RestartTimes.Count)/5)."
        $notifyIcon.ShowBalloonTip(3500, 'CoPlanner', "El servidor se detuvo. Reiniciando en ${backoffSec}s…", [System.Windows.Forms.ToolTipIcon]::Warning)
        Update-TrayUI
        return
    }

    if (-not $script:ServerReady) {
        if (Test-ServerHealthy) {
            $script:ServerReady = $true
            Update-TrayUI
            if ($script:InitialOpenPending) {
                $script:InitialOpenPending = $false
                Open-CoPlannerInBrowser
            }
        }
    } else {
        Update-TrayUI
    }
})

# Arrancar servidor y bucle de eventos de bandeja
Start-ServerProcess
$timer.Start()

try {
    [System.Windows.Forms.Application]::Run()
} finally {
    $timer.Stop()
    Stop-ServerProcess
    $notifyIcon.Visible = $false
    $notifyIcon.Dispose()
    try { $mutex.ReleaseMutex() | Out-Null } catch {}
    $mutex.Dispose()
}
