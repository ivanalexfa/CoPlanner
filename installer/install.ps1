<#
.SYNOPSIS
    Instalador portable de CoPlanner para Windows 10/11 (compatible con Smart App Control).
    Se puede ejecutar localmente (Install-CoPlanner.cmd) o en linea desde PowerShell como Administrador:
        irm https://github.com/ivanalexfa/CoPlanner/releases/latest/download/install.ps1 | iex
#>
param(
    [string]$Version = '',
    [string]$InstallDir = '',
    [switch]$Silent,
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression.FileSystem

$RepoOwner = 'ivanalexfa'
$RepoName = 'CoPlanner'
$DataDir = Join-Path $env:ProgramData 'CoPlanner'
$LogsDir = Join-Path $DataDir 'logs'
$EnvPath = Join-Path $DataDir '.env.local'
$ProvisionedMarker = Join-Path $DataDir '.provisioned'
$IsInMemory = [string]::IsNullOrEmpty($PSCommandPath)

function Exit-Installer([int]$Code) {
    if ($IsInMemory) {
        if ($Code -ne 0) {
            throw "Instalacion detenida (codigo $Code)."
        }
        return
    }
    exit $Code
}

function Test-IsAdmin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Show-Msg([string]$Text, [string]$Title = 'CoPlanner', [string]$Icon = 'Information') {
    if ($Silent) { return }
    $mbIcon = [System.Windows.Forms.MessageBoxIcon]::$Icon
    [void][System.Windows.Forms.MessageBox]::Show($Text, $Title, [System.Windows.Forms.MessageBoxButtons]::OK, $mbIcon)
}

function Get-FileSha256([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function New-DesktopShortcut([string]$LinkPath, [string]$TargetExe, [string]$Arguments, [string]$WorkingDir, [string]$IconPath, [string]$Description) {
    $parent = Split-Path -Parent $LinkPath
    if (-not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $shell = New-Object -ComObject WScript.Shell
    $sc = $shell.CreateShortcut($LinkPath)
    $sc.TargetPath = $TargetExe
    $sc.Arguments = $Arguments
    $sc.WorkingDirectory = $WorkingDir
    if ($IconPath -and (Test-Path -LiteralPath $IconPath)) {
        $sc.IconLocation = "$IconPath,0"
    }
    $sc.Description = $Description
    $sc.Save()
}

# 1. Verificar privilegios de Administrador
if (-not (Test-IsAdmin)) {
    if (-not $IsInMemory -and (Test-Path -LiteralPath $PSCommandPath)) {
        $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"")
        if ($Version) { $argList += @('-Version', "`"$Version`"") }
        if ($InstallDir) { $argList += @('-InstallDir', "`"$InstallDir`"") }
        if ($Silent) { $argList += '-Silent' }
        if ($NoLaunch) { $argList += '-NoLaunch' }
        try {
            $proc = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList -PassThru -Wait
            exit $proc.ExitCode
        } catch {
            Show-Msg 'Se requieren permisos de Administrador para instalar CoPlanner.' 'CoPlanner - Permisos requeridos' 'Warning'
            exit 1
        }
    } else {
        $msg = "Abre PowerShell como Administrador y vuelve a ejecutar:`r`n`r`nirm https://github.com/$RepoOwner/$RepoName/releases/latest/download/install.ps1 | iex"
        Write-Host "[CoPlanner] $msg" -ForegroundColor Yellow
        Show-Msg $msg 'CoPlanner - Ejecutar como Administrador' 'Warning'
        Exit-Installer 1
    }
}

$DefaultTarget = if ($InstallDir) { $InstallDir } else { Join-Path $env:ProgramFiles 'CoPlanner' }
$IsUpgrade = (Test-Path -LiteralPath $EnvPath) -and (Test-Path -LiteralPath $ProvisionedMarker)
$HasLocalPostgres = [bool](Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Select-Object -First 1)

# 2. Detectar payload local (ZIP extraido) o remoto (irm | iex)
$LocalPayloadDir = ''
$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } elseif (-not $IsInMemory) { Split-Path -Parent $PSCommandPath } else { '' }
if ($ScriptDir) {
    $candidateApp = Join-Path $ScriptDir 'app'
    if (Test-Path -LiteralPath (Join-Path $candidateApp 'server.js')) {
        $LocalPayloadDir = $candidateApp
    }
}

$Config = @{
    TargetDir = $DefaultTarget
    DbMode = if ($IsUpgrade) { 'keep' } elseif ($HasLocalPostgres) { 'existing' } else { 'install' }
    DbHost = 'localhost'
    DbPort = 5432
    DbUser = 'postgres'
    DbPassword = ''
    DbName = 'coplanner'
    AppPort = 3000
    MdnsHost = 'coplanner.local'
    EnableAutostart = $true
    ConfigureFirewall = $true
    CreateDesktopIcon = $true
    LaunchAfterInstall = $true
}

# 3. Mostrar asistente grafico (salvo -Silent)
if (-not $Silent) {
    [System.Windows.Forms.Application]::EnableVisualStyles()

    $form = New-Object System.Windows.Forms.Form
    $form.Text = if ($IsUpgrade) { 'CoPlanner - Actualizar instalacion' } else { 'CoPlanner - Instalador Windows' }
    $form.Size = New-Object System.Drawing.Size(520, $(if ($IsUpgrade) { 410 } else { 615 }))
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.MaximizeBox = $false
    $form.MinimizeBox = $false
    $form.BackColor = [System.Drawing.Color]::FromArgb(250, 251, 249)
    $form.Font = New-Object System.Drawing.Font('Segoe UI', 9)

    $brandColor = [System.Drawing.Color]::FromArgb(15, 92, 77)

    # Cabecera corporativa
    $header = New-Object System.Windows.Forms.Panel
    $header.Dock = 'Top'
    $header.Height = 68
    $header.BackColor = $brandColor
    $form.Controls.Add($header)

    $lblTitle = New-Object System.Windows.Forms.Label
    $lblTitle.Text = if ($IsUpgrade) { 'Actualizar CoPlanner' } else { 'CoPlanner - Instalador Windows' }
    $lblTitle.ForeColor = [System.Drawing.Color]::White
    $lblTitle.Font = New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)
    $lblTitle.Location = New-Object System.Drawing.Point(20, 12)
    $lblTitle.AutoSize = $true
    $header.Controls.Add($lblTitle)

    $lblSub = New-Object System.Windows.Forms.Label
    $lblSub.Text = if ($IsUpgrade) { 'Se conservaran tu base de datos, archivos y configuracion.' } else { 'Servidor local LAN + Bandeja del sistema (sin .exe sin firmar)' }
    $lblSub.ForeColor = [System.Drawing.Color]::FromArgb(215, 245, 235)
    $lblSub.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $lblSub.Location = New-Object System.Drawing.Point(21, 41)
    $lblSub.AutoSize = $true
    $header.Controls.Add($lblSub)

    $y = 84

    # Carpeta de instalacion
    $lblDir = New-Object System.Windows.Forms.Label
    $lblDir.Text = 'Carpeta de instalacion:'
    $lblDir.Location = New-Object System.Drawing.Point(20, $y)
    $lblDir.AutoSize = $true
    $form.Controls.Add($lblDir)
    $y += 20

    $txtDir = New-Object System.Windows.Forms.TextBox
    $txtDir.Text = $DefaultTarget
    $txtDir.Location = New-Object System.Drawing.Point(20, $y)
    $txtDir.Size = New-Object System.Drawing.Size(385, 24)
    $form.Controls.Add($txtDir)

    $btnBrowse = New-Object System.Windows.Forms.Button
    $btnBrowse.Text = 'Examinar...'
    $btnBrowse.Location = New-Object System.Drawing.Point(412, ($y - 1))
    $btnBrowse.Size = New-Object System.Drawing.Size(80, 26)
    $btnBrowse.Add_Click({
        $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
        $dlg.SelectedPath = $txtDir.Text
        if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
            $txtDir.Text = $dlg.SelectedPath
        }
    })
    $form.Controls.Add($btnBrowse)
    $y += 38

    $radioInstallPg = $null
    $radioExistingPg = $null
    $txtAutoPass = $null
    $txtDbHost = $null
    $txtDbPort = $null
    $txtDbUser = $null
    $txtDbPass = $null
    $txtDbName = $null
    $txtAppPort = $null
    $txtMdnsHost = $null

    if ($IsUpgrade) {
        $grpInfo = New-Object System.Windows.Forms.GroupBox
        $grpInfo.Text = 'Instalacion existente detectada'
        $grpInfo.Location = New-Object System.Drawing.Point(20, $y)
        $grpInfo.Size = New-Object System.Drawing.Size(472, 68)
        $form.Controls.Add($grpInfo)

        $lblInfo = New-Object System.Windows.Forms.Label
        $lblInfo.Text = "Se detecto una configuracion previa en:`r`n$EnvPath`r`nSe actualizara el programa y se aplicaran migraciones sin borrar datos."
        $lblInfo.Location = New-Object System.Drawing.Point(12, 20)
        $lblInfo.Size = New-Object System.Drawing.Size(448, 42)
        $grpInfo.Controls.Add($lblInfo)
        $y += 82
    } else {
        # Base de datos
        $grpDb = New-Object System.Windows.Forms.GroupBox
        $grpDb.Text = 'Base de datos PostgreSQL'
        $grpDb.Location = New-Object System.Drawing.Point(20, $y)
        $grpDb.Size = New-Object System.Drawing.Size(472, 224)
        $form.Controls.Add($grpDb)

        $radioInstallPg = New-Object System.Windows.Forms.RadioButton
        $radioInstallPg.Text = 'Instalar PostgreSQL 16 automaticamente (recomendado)'
        $radioInstallPg.Location = New-Object System.Drawing.Point(14, 22)
        $radioInstallPg.AutoSize = $true
        $radioInstallPg.Checked = (-not $HasLocalPostgres)
        $grpDb.Controls.Add($radioInstallPg)

        $lblAutoPass = New-Object System.Windows.Forms.Label
        $lblAutoPass.Text = 'Contrasena postgres (opcional, vacio = aleatoria):'
        $lblAutoPass.Location = New-Object System.Drawing.Point(34, 48)
        $lblAutoPass.AutoSize = $true
        $grpDb.Controls.Add($lblAutoPass)

        $txtAutoPass = New-Object System.Windows.Forms.TextBox
        $txtAutoPass.Location = New-Object System.Drawing.Point(34, 67)
        $txtAutoPass.Size = New-Object System.Drawing.Size(418, 23)
        $txtAutoPass.UseSystemPasswordChar = $true
        $grpDb.Controls.Add($txtAutoPass)

        $radioExistingPg = New-Object System.Windows.Forms.RadioButton
        $radioExistingPg.Text = 'Usar un servidor PostgreSQL existente'
        $radioExistingPg.Location = New-Object System.Drawing.Point(14, 100)
        $radioExistingPg.AutoSize = $true
        $radioExistingPg.Checked = $HasLocalPostgres
        $grpDb.Controls.Add($radioExistingPg)

        $lblDbHost = New-Object System.Windows.Forms.Label
        $lblDbHost.Text = 'Host:'
        $lblDbHost.Location = New-Object System.Drawing.Point(34, 126)
        $lblDbHost.AutoSize = $true
        $grpDb.Controls.Add($lblDbHost)

        $txtDbHost = New-Object System.Windows.Forms.TextBox
        $txtDbHost.Text = 'localhost'
        $txtDbHost.Location = New-Object System.Drawing.Point(34, 144)
        $txtDbHost.Size = New-Object System.Drawing.Size(170, 23)
        $grpDb.Controls.Add($txtDbHost)

        $lblDbPort = New-Object System.Windows.Forms.Label
        $lblDbPort.Text = 'Puerto:'
        $lblDbPort.Location = New-Object System.Drawing.Point(214, 126)
        $lblDbPort.AutoSize = $true
        $grpDb.Controls.Add($lblDbPort)

        $txtDbPort = New-Object System.Windows.Forms.TextBox
        $txtDbPort.Text = '5432'
        $txtDbPort.Location = New-Object System.Drawing.Point(214, 144)
        $txtDbPort.Size = New-Object System.Drawing.Size(70, 23)
        $grpDb.Controls.Add($txtDbPort)

        $lblDbName = New-Object System.Windows.Forms.Label
        $lblDbName.Text = 'Base de datos:'
        $lblDbName.Location = New-Object System.Drawing.Point(294, 126)
        $lblDbName.AutoSize = $true
        $grpDb.Controls.Add($lblDbName)

        $txtDbName = New-Object System.Windows.Forms.TextBox
        $txtDbName.Text = 'coplanner'
        $txtDbName.Location = New-Object System.Drawing.Point(294, 144)
        $txtDbName.Size = New-Object System.Drawing.Size(158, 23)
        $grpDb.Controls.Add($txtDbName)

        $lblDbUser = New-Object System.Windows.Forms.Label
        $lblDbUser.Text = 'Usuario:'
        $lblDbUser.Location = New-Object System.Drawing.Point(34, 173)
        $lblDbUser.AutoSize = $true
        $grpDb.Controls.Add($lblDbUser)

        $txtDbUser = New-Object System.Windows.Forms.TextBox
        $txtDbUser.Text = 'postgres'
        $txtDbUser.Location = New-Object System.Drawing.Point(34, 191)
        $txtDbUser.Size = New-Object System.Drawing.Size(170, 23)
        $grpDb.Controls.Add($txtDbUser)

        $lblDbPass = New-Object System.Windows.Forms.Label
        $lblDbPass.Text = 'Contrasena de PostgreSQL:'
        $lblDbPass.Location = New-Object System.Drawing.Point(214, 173)
        $lblDbPass.AutoSize = $true
        $grpDb.Controls.Add($lblDbPass)

        $txtDbPass = New-Object System.Windows.Forms.TextBox
        $txtDbPass.Location = New-Object System.Drawing.Point(214, 191)
        $txtDbPass.Size = New-Object System.Drawing.Size(238, 23)
        $txtDbPass.UseSystemPasswordChar = $true
        $grpDb.Controls.Add($txtDbPass)

        $updateDbFields = {
            $inst = $radioInstallPg.Checked
            $lblAutoPass.Enabled = $inst
            $txtAutoPass.Enabled = $inst
            $lblDbHost.Enabled = (-not $inst)
            $txtDbHost.Enabled = (-not $inst)
            $lblDbPort.Enabled = (-not $inst)
            $txtDbPort.Enabled = (-not $inst)
            $lblDbName.Enabled = (-not $inst)
            $txtDbName.Enabled = (-not $inst)
            $lblDbUser.Enabled = (-not $inst)
            $txtDbUser.Enabled = (-not $inst)
            $lblDbPass.Enabled = (-not $inst)
            $txtDbPass.Enabled = (-not $inst)
        }
        $radioInstallPg.Add_CheckedChanged($updateDbFields)
        $radioExistingPg.Add_CheckedChanged($updateDbFields)
        & $updateDbFields

        $y += 236

        # Red local
        $grpNet = New-Object System.Windows.Forms.GroupBox
        $grpNet.Text = 'Red local (LAN)'
        $grpNet.Location = New-Object System.Drawing.Point(20, $y)
        $grpNet.Size = New-Object System.Drawing.Size(472, 68)
        $form.Controls.Add($grpNet)

        $lblPort = New-Object System.Windows.Forms.Label
        $lblPort.Text = 'Puerto HTTP interno:'
        $lblPort.Location = New-Object System.Drawing.Point(14, 20)
        $lblPort.AutoSize = $true
        $grpNet.Controls.Add($lblPort)

        $txtAppPort = New-Object System.Windows.Forms.TextBox
        $txtAppPort.Text = '3000'
        $txtAppPort.Location = New-Object System.Drawing.Point(14, 38)
        $txtAppPort.Size = New-Object System.Drawing.Size(110, 23)
        $grpNet.Controls.Add($txtAppPort)

        $lblMdns = New-Object System.Windows.Forms.Label
        $lblMdns.Text = 'Alias mDNS opcional:'
        $lblMdns.Location = New-Object System.Drawing.Point(148, 20)
        $lblMdns.AutoSize = $true
        $grpNet.Controls.Add($lblMdns)

        $txtMdnsHost = New-Object System.Windows.Forms.TextBox
        $txtMdnsHost.Text = 'coplanner.local'
        $txtMdnsHost.Location = New-Object System.Drawing.Point(148, 38)
        $txtMdnsHost.Size = New-Object System.Drawing.Size(304, 23)
        $grpNet.Controls.Add($txtMdnsHost)

        $y += 80
    }

    # Opciones de sistema
    $chkAutostart = New-Object System.Windows.Forms.CheckBox
    $chkAutostart.Text = 'Iniciar CoPlanner automaticamente con Windows'
    $chkAutostart.Checked = $true
    $chkAutostart.Location = New-Object System.Drawing.Point(22, $y)
    $chkAutostart.AutoSize = $true
    $form.Controls.Add($chkAutostart)
    $y += 24

    $chkFirewall = New-Object System.Windows.Forms.CheckBox
    $chkFirewall.Text = 'Configurar reglas de Firewall para acceso en red LAN'
    $chkFirewall.Checked = $true
    $chkFirewall.Location = New-Object System.Drawing.Point(22, $y)
    $chkFirewall.AutoSize = $true
    $form.Controls.Add($chkFirewall)
    $y += 24

    $chkDesktop = New-Object System.Windows.Forms.CheckBox
    $chkDesktop.Text = 'Crear acceso directo en el Escritorio'
    $chkDesktop.Checked = $true
    $chkDesktop.Location = New-Object System.Drawing.Point(22, $y)
    $chkDesktop.AutoSize = $true
    $form.Controls.Add($chkDesktop)
    $y += 24

    $chkLaunch = New-Object System.Windows.Forms.CheckBox
    $chkLaunch.Text = 'Iniciar CoPlanner al terminar (en la bandeja del sistema)'
    $chkLaunch.Checked = (-not $NoLaunch)
    $chkLaunch.Location = New-Object System.Drawing.Point(22, $y)
    $chkLaunch.AutoSize = $true
    $form.Controls.Add($chkLaunch)
    $y += 38

    # Botones
    $btnCancel = New-Object System.Windows.Forms.Button
    $btnCancel.Text = 'Cancelar'
    $btnCancel.Location = New-Object System.Drawing.Point(272, $y)
    $btnCancel.Size = New-Object System.Drawing.Size(96, 32)
    $btnCancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
    $form.Controls.Add($btnCancel)

    $btnOk = New-Object System.Windows.Forms.Button
    $btnOk.Text = if ($IsUpgrade) { 'Actualizar CoPlanner' } else { 'Instalar CoPlanner' }
    $btnOk.Location = New-Object System.Drawing.Point(376, $y)
    $btnOk.Size = New-Object System.Drawing.Size(116, 32)
    $btnOk.BackColor = $brandColor
    $btnOk.ForeColor = [System.Drawing.Color]::White
    $btnOk.FlatStyle = 'Flat'
    $btnOk.Add_Click({
        $targetVal = $txtDir.Text.Trim()
        if (-not $targetVal) {
            Show-Msg 'Selecciona una carpeta de instalacion valida.' 'CoPlanner' 'Warning'
            return
        }
        if (-not $IsUpgrade -and $radioExistingPg.Checked) {
            if (-not $txtDbHost.Text.Trim() -or -not $txtDbUser.Text.Trim() -or -not $txtDbName.Text.Trim()) {
                Show-Msg 'Completa Host, Usuario y Base de datos de PostgreSQL.' 'CoPlanner' 'Warning'
                return
            }
            if (-not $txtDbPass.Text) {
                Show-Msg 'Ingresa la contrasena de PostgreSQL para conectarse.' 'CoPlanner' 'Warning'
                return
            }
            $parsedDbPort = 0
            if (-not [int]::TryParse($txtDbPort.Text.Trim(), [ref]$parsedDbPort) -or $parsedDbPort -lt 1 -or $parsedDbPort -gt 65535) {
                Show-Msg 'El puerto de PostgreSQL debe ser un numero entre 1 y 65535.' 'CoPlanner' 'Warning'
                return
            }
        }
        if (-not $IsUpgrade) {
            $parsedAppPort = 0
            if (-not [int]::TryParse($txtAppPort.Text.Trim(), [ref]$parsedAppPort) -or $parsedAppPort -lt 1 -or $parsedAppPort -gt 65535) {
                Show-Msg 'El puerto HTTP interno debe ser un numero entre 1 y 65535.' 'CoPlanner' 'Warning'
                return
            }
        }
        $form.DialogResult = [System.Windows.Forms.DialogResult]::OK
        $form.Close()
    })
    $form.Controls.Add($btnOk)
    $form.AcceptButton = $btnOk
    $form.CancelButton = $btnCancel

    $dlgResult = $form.ShowDialog()
    if ($dlgResult -ne [System.Windows.Forms.DialogResult]::OK) {
        Write-Host '[CoPlanner] Instalacion cancelada por el usuario.' -ForegroundColor Yellow
        Exit-Installer 0
    }

    $Config.TargetDir = $txtDir.Text.Trim()
    $Config.EnableAutostart = [bool]$chkAutostart.Checked
    $Config.ConfigureFirewall = [bool]$chkFirewall.Checked
    $Config.CreateDesktopIcon = [bool]$chkDesktop.Checked
    $Config.LaunchAfterInstall = [bool]$chkLaunch.Checked
    if (-not $IsUpgrade) {
        if ($radioInstallPg.Checked) {
            $Config.DbMode = 'install'
            $Config.DbPassword = $txtAutoPass.Text
        } else {
            $Config.DbMode = 'existing'
            $Config.DbHost = $txtDbHost.Text.Trim()
            $Config.DbPort = [int]$txtDbPort.Text.Trim()
            $Config.DbUser = $txtDbUser.Text.Trim()
            $Config.DbPassword = $txtDbPass.Text
            $Config.DbName = $txtDbName.Text.Trim()
        }
        $Config.AppPort = [int]$txtAppPort.Text.Trim()
        $Config.MdnsHost = $txtMdnsHost.Text.Trim()
        if (-not $Config.MdnsHost) { $Config.MdnsHost = 'coplanner.local' }
    }
}

# 4. Ejecutar instalacion / actualizacion
$TempRoot = ''
$TempPassFile = ''
$InstalledVersion = $Version

try {
    $PayloadDir = $LocalPayloadDir

    if (-not $PayloadDir) {
        Write-Host '[CoPlanner] Consultando la ultima version en GitHub Releases...' -ForegroundColor Cyan
        $TempRoot = Join-Path $env:TEMP ("coplanner-install-" + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $TempRoot -Force | Out-Null

        $apiUrl = if ($Version) {
            "https://api.github.com/repos/$RepoOwner/$RepoName/releases/tags/v$($Version.TrimStart('v'))"
        } else {
            "https://api.github.com/repos/$RepoOwner/$RepoName/releases/latest"
        }

        $headers = @{ 'User-Agent' = 'CoPlanner-Portable-Installer' }
        $release = Invoke-RestMethod -Uri $apiUrl -Headers $headers -UseBasicParsing
        if (-not $InstalledVersion -and $release.tag_name) {
            $InstalledVersion = $release.tag_name.TrimStart('v')
        }

        $zipAsset = $release.assets | Where-Object { $_.name -like 'CoPlanner-Portable-*.zip' } | Select-Object -First 1
        $sumsAsset = $release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1

        if (-not $zipAsset) {
            throw "No se encontro CoPlanner-Portable-*.zip en el release $($release.tag_name)."
        }
        if (-not $sumsAsset) {
            throw "No se encontro SHA256SUMS.txt en el release $($release.tag_name)."
        }

        $zipPath = Join-Path $TempRoot $zipAsset.name
        $sumsPath = Join-Path $TempRoot 'SHA256SUMS.txt'

        Write-Host "[CoPlanner] Descargando $($zipAsset.name)..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $zipPath -Headers $headers -UseBasicParsing
        Invoke-WebRequest -Uri $sumsAsset.browser_download_url -OutFile $sumsPath -Headers $headers -UseBasicParsing

        Write-Host '[CoPlanner] Verificando integridad SHA-256...' -ForegroundColor Cyan
        $expectedHash = ''
        foreach ($line in (Get-Content -LiteralPath $sumsPath -Encoding UTF8)) {
            if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') {
                $h = $Matches[1].ToLowerInvariant()
                $name = $Matches[2].Trim()
                if ($name -ieq $zipAsset.name) {
                    $expectedHash = $h
                    break
                }
            }
        }
        if (-not $expectedHash) {
            throw "SHA256SUMS.txt no contiene el hash esperado para $($zipAsset.name)."
        }
        $actualHash = Get-FileSha256 $zipPath
        if ($actualHash -ne $expectedHash) {
            throw "La verificacion SHA-256 fallo.`r`nEsperado: $expectedHash`r`nObtenido: $actualHash"
        }

        $extractDir = Join-Path $TempRoot 'extracted'
        Write-Host '[CoPlanner] Extrayendo paquete...' -ForegroundColor Cyan
        [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $extractDir)

        $PayloadDir = Join-Path $extractDir 'app'
        if (-not (Test-Path -LiteralPath (Join-Path $PayloadDir 'server.js'))) {
            throw 'El paquete ZIP descargado no tiene la estructura esperada (falta app\server.js).'
        }
    }

    $TargetDir = $Config.TargetDir
    Write-Host "[CoPlanner] Destino: $TargetDir" -ForegroundColor Cyan

    # Detener instancia previa si existe
    $stopScript = Join-Path $TargetDir 'runtime\stop-coplanner.ps1'
    if (Test-Path -LiteralPath $stopScript) {
        Write-Host '[CoPlanner] Deteniendo instancia en ejecucion...' -ForegroundColor Cyan
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stopScript -AppDir $TargetDir -DataDir $DataDir | Out-Null
    }

    # Copiar archivos de aplicacion
    Write-Host '[CoPlanner] Copiando archivos de CoPlanner...' -ForegroundColor Cyan
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    $roboArgs = @($PayloadDir, $TargetDir, '/E', '/R:3', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NC', '/NS', '/NP')
    & robocopy.exe @roboArgs | Out-Null
    if ($LASTEXITCODE -ge 8) {
        throw "Error al copiar archivos hacia $TargetDir (robocopy exit code $LASTEXITCODE)."
    }

    # Asegurar version para el registro de Windows
    $targetPkgPath = Join-Path $TargetDir 'package.json'
    if (-not $InstalledVersion -and (Test-Path -LiteralPath $targetPkgPath)) {
        try {
            $targetPkg = Get-Content -Raw -LiteralPath $targetPkgPath | ConvertFrom-Json
            $InstalledVersion = $targetPkg.version
        } catch {
            $InstalledVersion = '0.3.0'
        }
    }
    if (-not $InstalledVersion) { $InstalledVersion = '0.3.0' }

    # Ejecutar provision.ps1
    $provisionScript = Join-Path $TargetDir 'installer\provision.ps1'
    if (-not (Test-Path -LiteralPath $provisionScript)) {
        throw "No se encontro $provisionScript."
    }

    Write-Host '[CoPlanner] Provisionando dependencias, base de datos y servicios...' -ForegroundColor Cyan
    $provArgs = @(
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', $provisionScript,
        '-AppDir', $TargetDir,
        '-DataDir', $DataDir,
        '-DbMode', $Config.DbMode,
        '-DbHost', $Config.DbHost,
        '-DbPort', "$($Config.DbPort)",
        '-DbUser', $Config.DbUser,
        '-DbName', $Config.DbName,
        '-AppPort', "$($Config.AppPort)",
        '-MdnsHost', $Config.MdnsHost
    )
    if ($Config.DbPassword) {
        $TempPassFile = Join-Path $env:TEMP ("coplanner-dbpass-" + [Guid]::NewGuid().ToString('N') + '.tmp')
        [System.IO.File]::WriteAllText($TempPassFile, $Config.DbPassword, (New-Object System.Text.UTF8Encoding($false)))
        $provArgs += @('-DbPasswordFile', $TempPassFile)
    }
    if ($Config.EnableAutostart) { $provArgs += '-EnableAutostart' }
    if ($Config.ConfigureFirewall) { $provArgs += '-ConfigureFirewall' }

    & powershell.exe @provArgs
    $provExit = $LASTEXITCODE
    if ($provExit -ne 0) {
        $errSummaryPath = Join-Path $LogsDir 'install-error.txt'
        $installLogPath = Join-Path $LogsDir 'install.log'
        $detail = if (Test-Path -LiteralPath $errSummaryPath) {
            (Get-Content -Raw -LiteralPath $errSummaryPath).Trim()
        } else {
            "El provisionamiento termino con codigo $provExit."
        }
        throw "$detail`r`n`r`nRevisa el registro en: $installLogPath"
    }

    # Crear accesos directos
    $wscriptExe = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $trayVbs = Join-Path $TargetDir 'runtime\launch-tray.vbs'
    $iconPath = Join-Path $TargetDir 'assets\coplanner.ico'
    $scArgs = "`"$trayVbs`""

    Write-Host '[CoPlanner] Creando accesos directos...' -ForegroundColor Cyan
    $startMenuLink = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\CoPlanner.lnk'
    New-DesktopShortcut -LinkPath $startMenuLink -TargetExe $wscriptExe -Arguments $scArgs -WorkingDir $TargetDir -IconPath $iconPath -Description 'CoPlanner - Servidor local y bandeja del sistema'

    if ($Config.CreateDesktopIcon) {
        $desktopLink = Join-Path $env:PUBLIC 'Desktop\CoPlanner.lnk'
        New-DesktopShortcut -LinkPath $desktopLink -TargetExe $wscriptExe -Arguments $scArgs -WorkingDir $TargetDir -IconPath $iconPath -Description 'CoPlanner - Servidor local y bandeja del sistema'
    }

    # Registrar en Programas y caracteristicas de Windows
    $uninstKey = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\CoPlanner'
    $uninstScript = Join-Path $TargetDir 'installer\Uninstall-CoPlanner.ps1'
    New-Item -Path $uninstKey -Force | Out-Null
    Set-ItemProperty -Path $uninstKey -Name 'DisplayName' -Value 'CoPlanner'
    Set-ItemProperty -Path $uninstKey -Name 'DisplayVersion' -Value $InstalledVersion
    Set-ItemProperty -Path $uninstKey -Name 'Publisher' -Value 'CoPlanner'
    Set-ItemProperty -Path $uninstKey -Name 'DisplayIcon' -Value $iconPath
    Set-ItemProperty -Path $uninstKey -Name 'InstallLocation' -Value $TargetDir
    Set-ItemProperty -Path $uninstKey -Name 'URLInfoAbout' -Value "https://github.com/$RepoOwner/$RepoName"
    Set-ItemProperty -Path $uninstKey -Name 'UninstallString' -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$uninstScript`""
    Set-ItemProperty -Path $uninstKey -Name 'NoModify' -Value 1 -Type DWord
    Set-ItemProperty -Path $uninstKey -Name 'NoRepair' -Value 1 -Type DWord

    # Iniciar bandeja del sistema
    if ($Config.LaunchAfterInstall -and (-not $NoLaunch) -and (Test-Path -LiteralPath $trayVbs)) {
        Write-Host '[CoPlanner] Iniciando CoPlanner en la bandeja del sistema...' -ForegroundColor Cyan
        Start-Process -FilePath $wscriptExe -ArgumentList "`"$trayVbs`"" -WorkingDirectory $TargetDir | Out-Null
    }

    $doneMsg = if ($IsUpgrade) {
        "CoPlanner v$InstalledVersion se actualizo correctamente en:`r`n$TargetDir"
    } else {
        "CoPlanner v$InstalledVersion se instalo correctamente en:`r`n$TargetDir`r`n`r`nPuedes abrirlo desde el icono junto al reloj, el menu Inicio o el acceso directo del Escritorio."
    }
    Write-Host "[CoPlanner] LISTO: $doneMsg" -ForegroundColor Green
    Show-Msg $doneMsg 'CoPlanner - Instalacion completada' 'Information'
} catch {
    $errText = $_.Exception.Message
    Write-Host "[CoPlanner][ERROR] $errText" -ForegroundColor Red
    Show-Msg $errText 'CoPlanner - Error de instalacion' 'Error'
    Exit-Installer 1
} finally {
    if ($TempPassFile -and (Test-Path -LiteralPath $TempPassFile)) {
        Remove-Item -LiteralPath $TempPassFile -Force -ErrorAction SilentlyContinue
    }
    if ($TempRoot -and (Test-Path -LiteralPath $TempRoot)) {
        Remove-Item -LiteralPath $TempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}
