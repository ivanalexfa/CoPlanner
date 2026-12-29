<#
.SYNOPSIS
    Provisiona dependencias (Node.js LTS, PostgreSQL), permisos, .env.local, migraciones,
    Firewall de Windows y tarea de inicio automatico para CoPlanner.
#>
param(
    [Parameter(Mandatory = $true)][string]$AppDir,
    [string]$DataDir = (Join-Path $env:ProgramData 'CoPlanner'),
    [ValidateSet('keep', 'install', 'existing')][string]$DbMode = 'keep',
    [string]$DbHost = 'localhost',
    [int]$DbPort = 5432,
    [string]$DbUser = 'postgres',
    [string]$DbPassword = '',
    [string]$DbPasswordFile = '',
    [string]$DbName = 'coplanner',
    [int]$AppPort = 3000,
    [string]$MdnsHost = 'coplanner.local',
    [switch]$EnableAutostart,
    [switch]$ConfigureFirewall
)

$ErrorActionPreference = 'Stop'

$LogsDir = Join-Path $DataDir 'logs'
$StorageDir = Join-Path $DataDir 'storage'
$EnvPath = Join-Path $DataDir '.env.local'
$InstallLog = Join-Path $LogsDir 'install.log'
$ErrorSummaryFile = Join-Path $LogsDir 'install-error.txt'
$ProvisionedMarker = Join-Path $DataDir '.provisioned'

New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
New-Item -ItemType Directory -Path $StorageDir -Force | Out-Null

function Write-InstallLog([string]$Msg) {
    $stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    $line = "[$stamp] $Msg"
    Write-Output $line
    Add-Content -LiteralPath $InstallLog -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue
}

function Refresh-Path {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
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

function Get-NodeMajor([string]$NodeExe) {
    try {
        $ver = (& $NodeExe -v).Trim().TrimStart('v')
        return [int]($ver.Split('.')[0])
    } catch {
        return 0
    }
}

function New-RandomPassword([int]$Length = 24) {
    $chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $sb = New-Object System.Text.StringBuilder
    foreach ($b in $bytes) {
        [void]$sb.Append($chars[$b % $chars.Length])
    }
    return $sb.ToString()
}

function New-HexSecret([int]$ByteCount = 32) {
    $bytes = New-Object byte[] $ByteCount
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Read-ExistingEnv([string]$Path) {
    $map = @{}
    if (-not (Test-Path -LiteralPath $Path)) { return $map }
    foreach ($raw in Get-Content -LiteralPath $Path -Encoding UTF8) {
        $line = $raw.Trim()
        if (-not $line -or $line.StartsWith('#')) { continue }
        $eq = $line.IndexOf('=')
        if ($eq -lt 1) { continue }
        $k = $line.Substring(0, $eq).Trim()
        $v = $line.Substring($eq + 1).Trim()
        $map[$k] = $v
    }
    return $map
}

function Wait-TcpPort([string]$HostName, [int]$Port, [int]$TimeoutSeconds = 45) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $iar = $client.BeginConnect($HostName, $Port, $null, $null)
            if ($iar.AsyncWaitHandle.WaitOne(1000, $false) -and $client.Connected) {
                $client.Close()
                return $true
            }
            $client.Close()
        } catch {
            # reintentar
        }
        Start-Sleep -Milliseconds 1000
    }
    return $false
}

try {
    Remove-Item -LiteralPath $ErrorSummaryFile -Force -ErrorAction SilentlyContinue
    Write-InstallLog "=== Inicio de provisionamiento CoPlanner ==="
    Write-InstallLog "AppDir=$AppDir | DataDir=$DataDir | DbMode=$DbMode"

    if ($DbPasswordFile -and (Test-Path -LiteralPath $DbPasswordFile)) {
        $rawPass = [System.IO.File]::ReadAllText($DbPasswordFile, [System.Text.Encoding]::UTF8)
        $DbPassword = ($rawPass -replace '(\r?\n)+$', '')
        Remove-Item -LiteralPath $DbPasswordFile -Force -ErrorAction SilentlyContinue
    }

    # 1. Permisos en C:\ProgramData\CoPlanner (SID universal de BUILTIN\Users)
    Write-InstallLog "Configurando permisos en $DataDir..."
    & icacls.exe "$DataDir" /grant "*S-1-5-32-545:(OI)(CI)M" /T /C /Q | Out-Null

    # 2. Node.js LTS (>= 20)
    $winget = Get-Command 'winget.exe' -ErrorAction SilentlyContinue
    $nodeExe = Find-NodeExe
    $nodeMajor = if ($nodeExe) { Get-NodeMajor $nodeExe } else { 0 }

    if ($nodeExe -and $nodeMajor -ge 20) {
        Write-InstallLog "Node.js encontrado: $nodeExe (v$nodeMajor)"
    } else {
        if (-not $winget) {
            throw "Node.js 20 LTS no esta instalado y winget no esta disponible en este equipo. Instala Node.js LTS desde https://nodejs.org."
        }
        Write-InstallLog "Instalando Node.js LTS con winget..."
        & $winget.Source install --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements | Tee-Object -FilePath $InstallLog -Append
        Refresh-Path
        $nodeExe = Find-NodeExe
        if (-not $nodeExe) {
            throw "Node.js LTS no quedo disponible tras la instalacion. Reinicia el equipo o instalalo manualmente."
        }
        Write-InstallLog "Node.js instalado en: $nodeExe"
    }

    # 3. PostgreSQL y .env.local
    $existingEnv = Read-ExistingEnv $EnvPath

    if ($DbMode -eq 'keep' -and $existingEnv.ContainsKey('DATABASE_URL')) {
        Write-InstallLog "Modo actualizacion: conservando .env.local existente."
        if (-not $existingEnv.ContainsKey('STORAGE_DIR')) {
            Add-Content -LiteralPath $EnvPath -Value "STORAGE_DIR=$StorageDir" -Encoding UTF8
        }
    } else {
        Remove-Item -LiteralPath $ProvisionedMarker -Force -ErrorAction SilentlyContinue
        if ($DbMode -eq 'install') {
            $pgSvc = Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Select-Object -First 1
            if (-not $pgSvc) {
                if (-not $winget) {
                    throw "PostgreSQL no esta instalado y winget no esta disponible. Instalalo manualmente o selecciona 'Usar PostgreSQL existente'."
                }
                if (-not $DbPassword) {
                    $DbPassword = New-RandomPassword 24
                    Write-InstallLog "Generada contrasena segura aleatoria para el usuario postgres."
                }
                Write-InstallLog "Instalando PostgreSQL 16 desatendido con winget..."
                $pgOverride = "--mode unattended --superpassword `"$DbPassword`" --serverport $DbPort --servicename postgresql-x64-16"
                & $winget.Source install --id PostgreSQL.PostgreSQL.16 -e --silent --accept-source-agreements --accept-package-agreements --override $pgOverride | Tee-Object -FilePath $InstallLog -Append
                $pgSvc = Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Select-Object -First 1
                if (-not $pgSvc) {
                    throw "La instalacion de PostgreSQL no creo el servicio esperado. Revisa $InstallLog."
                }
            }
            if ($pgSvc.Status -ne 'Running') {
                Write-InstallLog "Iniciando servicio $($pgSvc.Name)..."
                Start-Service -Name $pgSvc.Name
            }
            Write-InstallLog "Esperando a que PostgreSQL responda en ${DbHost}:${DbPort}..."
            if (-not (Wait-TcpPort $DbHost $DbPort 45)) {
                throw "PostgreSQL no respondio en ${DbHost}:${DbPort} tras 45 segundos."
            }
        }

        $encUser = [System.Uri]::EscapeDataString($DbUser)
        $encPass = [System.Uri]::EscapeDataString($DbPassword)
        $encDb = [System.Uri]::EscapeDataString($DbName)
        $auth = if ($DbPassword) { "${encUser}:${encPass}" } else { $encUser }
        $dbUrl = "postgresql://${auth}@${DbHost}:${DbPort}/${encDb}"
        $secret = if ($existingEnv.ContainsKey('SESSION_SECRET') -and $existingEnv['SESSION_SECRET']) {
            $existingEnv['SESSION_SECRET']
        } else {
            New-HexSecret 32
        }

        $envLines = @(
            "DATABASE_URL=$dbUrl",
            "SESSION_SECRET=$secret",
            "PORT=$AppPort",
            "PUBLIC_PORT=80",
            "MDNS_HOST=$MdnsHost",
            "STORAGE_DIR=$StorageDir",
            "COOKIE_SECURE=false",
            ""
        )
        [System.IO.File]::WriteAllText($EnvPath, ($envLines -join "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
        Write-InstallLog "Archivo .env.local generado en $EnvPath"
    }

    # 4. Aplicar migraciones
    $migrateScript = Join-Path $AppDir 'scripts\db-migrate.mjs'
    Write-InstallLog "Ejecutando migraciones de PostgreSQL..."
    $env:COPLANNER_DATA_DIR = $DataDir
    $migPsi = New-Object System.Diagnostics.ProcessStartInfo
    $migPsi.FileName = $nodeExe
    $migPsi.Arguments = "`"$migrateScript`""
    $migPsi.WorkingDirectory = $AppDir
    $migPsi.CreateNoWindow = $true
    $migPsi.UseShellExecute = $false
    $migPsi.RedirectStandardOutput = $true
    $migPsi.RedirectStandardError = $true
    $migPsi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $migPsi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $migPsi.EnvironmentVariables['COPLANNER_DATA_DIR'] = $DataDir
    $migProc = [System.Diagnostics.Process]::Start($migPsi)
    $migStdOut = $migProc.StandardOutput.ReadToEnd()
    $migStdErr = $migProc.StandardError.ReadToEnd()
    $migProc.WaitForExit()
    $migExit = $migProc.ExitCode
    $migOutput = @()
    if ($migStdOut) { $migOutput += ($migStdOut -split "\r?\n") }
    if ($migStdErr) { $migOutput += ($migStdErr -split "\r?\n") }
    foreach ($line in $migOutput) {
        if ($line -and $line.Trim()) { Write-InstallLog "$($line.Trim())" }
    }
    if ($migExit -ne 0) {
        $migText = ($migOutput | ForEach-Object { "$_" }) -join "`n"
        if ($migText -match 'SCRAM-SERVER-FIRST-MESSAGE|client password must be a string|28P01|password authentication failed|autentificaci.*password|password.*fall') {
            throw "PostgreSQL rechazó la conexión por contraseña vacía o incorrecta para el usuario '$DbUser'. Vuelve a ejecutar el instalador e ingresa la contraseña correcta de PostgreSQL."
        }
        if ($migText -match 'ECONNREFUSED|ETIMEDOUT|ENOTFOUND') {
            throw "No se pudo conectar con PostgreSQL en ${DbHost}:${DbPort}. Verifica que el servicio PostgreSQL esté iniciado y que el host y puerto sean correctos."
        }
        $lastLine = ($migOutput | ForEach-Object { "$_".Trim() } | Where-Object { $_ } | Select-Object -Last 1)
        if ($lastLine) {
            throw "No se pudo conectar o migrar PostgreSQL: $lastLine Revisa $InstallLog."
        }
        throw "No se pudo conectar o migrar PostgreSQL. Verifica las credenciales y revisa $InstallLog."
    }

    # 5. Reglas de Firewall de Windows (idempotentes)
    if ($ConfigureFirewall) {
        Write-InstallLog "Configurando reglas de Firewall de Windows..."
        $rules = @(
            @{ Name = 'CoPlanner HTTP (80)'; Protocol = 'TCP'; LocalPort = '80' },
            @{ Name = "CoPlanner HTTP ($AppPort)"; Protocol = 'TCP'; LocalPort = "$AppPort" },
            @{ Name = 'CoPlanner mDNS (UDP 5353)'; Protocol = 'UDP'; LocalPort = '5353' }
        )
        foreach ($r in $rules) {
            Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
            New-NetFirewallRule -DisplayName $r.Name -Direction Inbound -Protocol $r.Protocol -LocalPort $r.LocalPort -Action Allow -Profile Private,Domain -ErrorAction SilentlyContinue | Out-Null
            Write-InstallLog "Regla de firewall lista: $($r.Name)"
        }
    }

    # 6. Tarea programada de inicio automatico
    if ($EnableAutostart) {
        Write-InstallLog "Activando inicio automatico con Windows..."
        $autostartScript = Join-Path $AppDir 'runtime\autostart.ps1'
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $autostartScript -Enable -AppDir $AppDir | ForEach-Object { Write-InstallLog "$_" }
    }

    $isoStamp = (Get-Date).ToUniversalTime().ToString('o')
    [System.IO.File]::WriteAllText($ProvisionedMarker, $isoStamp, (New-Object System.Text.UTF8Encoding($false)))

    Write-InstallLog "=== Provisionamiento completado correctamente ==="
    exit 0
} catch {
    $errMsg = $_.Exception.Message
    try {
        [System.IO.File]::WriteAllText($ErrorSummaryFile, $errMsg, (New-Object System.Text.UTF8Encoding($true)))
    } catch {
        # ignorar error al escribir resumen
    }
    Write-InstallLog "[ERROR] $errMsg"
    exit 1
} finally {
    if ($DbPasswordFile -and (Test-Path -LiteralPath $DbPasswordFile)) {
        Remove-Item -LiteralPath $DbPasswordFile -Force -ErrorAction SilentlyContinue
    }
}
