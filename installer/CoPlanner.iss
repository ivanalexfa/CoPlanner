; Instalador oficial de Windows para CoPlanner (Inno Setup 6)
#ifndef AppVersion
  #define AppVersion "0.3.1"
#endif

[Setup]
AppId={{8C9B5A42-6D31-4F7A-9B2E-4E7A1D9C3F10}
AppName=CoPlanner
AppVersion={#AppVersion}
AppPublisher=CoPlanner
AppPublisherURL=https://github.com/ivanalexfa/CoPlanner
AppSupportURL=https://github.com/ivanalexfa/CoPlanner/issues
AppUpdatesURL=https://github.com/ivanalexfa/CoPlanner/releases
LicenseFile=..\LICENSE
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany=CoPlanner
VersionInfoDescription=Instalador oficial de CoPlanner
VersionInfoProductName=CoPlanner
VersionInfoProductVersion={#AppVersion}.0
DefaultDirName={autopf}\CoPlanner
DefaultGroupName=CoPlanner
AllowNoIcons=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=assets\coplanner.ico
UninstallDisplayIcon={app}\assets\coplanner.ico
OutputDir=..\dist-installer
OutputBaseFilename=CoPlanner-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
DisableProgramGroupPage=yes

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el escritorio"; GroupDescription: "Accesos directos:"; Flags: checkedonce

[Files]
Source: "..\dist-installer\stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\CoPlanner"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\runtime\launch-tray.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\assets\coplanner.ico"
Name: "{autodesktop}\CoPlanner"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\runtime\launch-tray.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\assets\coplanner.ico"; Tasks: desktopicon

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\runtime\launch-tray.vbs"""; Description: "Iniciar CoPlanner ahora (en la bandeja del sistema)"; Flags: postinstall nowait skipifsilent; Check: CanLaunchAfterInstall

[Code]
var
  IsUpgrade: Boolean;
  HasLocalPostgres: Boolean;
  ProvisionSucceeded: Boolean;

  DbPage: TWizardPage;
  RadioInstallPg: TRadioButton;
  RadioExistingPg: TRadioButton;
  EdtAutoPass: TPasswordEdit;
  LblAutoPass: TNewStaticText;

  EdtDbHost: TNewEdit;
  EdtDbPort: TNewEdit;
  EdtDbUser: TNewEdit;
  EdtDbPass: TPasswordEdit;
  EdtDbName: TNewEdit;
  LblDbHost, LblDbPort, LblDbUser, LblDbPass, LblDbName: TNewStaticText;

  NetPage: TWizardPage;
  EdtAppPort: TNewEdit;
  EdtMdnsHost: TNewEdit;
  ChkAutostart: TNewCheckBox;
  ChkFirewall: TNewCheckBox;

function DetectLocalPostgresService(): Boolean;
var
  SubKeys: TArrayOfString;
  I: Integer;
begin
  Result := False;
  if RegGetSubkeyNames(HKLM, 'SYSTEM\CurrentControlSet\Services', SubKeys) then
  begin
    for I := 0 to GetArrayLength(SubKeys) - 1 do
    begin
      if Pos('postgresql', Lowercase(SubKeys[I])) = 1 then
      begin
        Result := True;
        Exit;
      end;
    end;
  end;
end;

procedure UpdateDbFieldState();
var
  InstallMode: Boolean;
begin
  if DbPage = nil then Exit;
  InstallMode := RadioInstallPg.Checked;

  LblAutoPass.Enabled := InstallMode;
  EdtAutoPass.Enabled := InstallMode;

  LblDbHost.Enabled := not InstallMode;
  EdtDbHost.Enabled := not InstallMode;
  LblDbPort.Enabled := not InstallMode;
  EdtDbPort.Enabled := not InstallMode;
  LblDbUser.Enabled := not InstallMode;
  EdtDbUser.Enabled := not InstallMode;
  LblDbPass.Enabled := not InstallMode;
  EdtDbPass.Enabled := not InstallMode;
  LblDbName.Enabled := not InstallMode;
  EdtDbName.Enabled := not InstallMode;
end;

procedure OnDbRadioClick(Sender: TObject);
begin
  UpdateDbFieldState();
end;

procedure InitializeWizard();
var
  TopY: Integer;
  EnvFile: String;
  NoteLbl: TNewStaticText;
begin
  EnvFile := ExpandConstant('{commonappdata}\CoPlanner\.env.local');
  IsUpgrade := FileExists(EnvFile) and FileExists(ExpandConstant('{commonappdata}\CoPlanner\.provisioned'));
  HasLocalPostgres := DetectLocalPostgresService();
  ProvisionSucceeded := False;

  { Pagina 1: Configuracion de PostgreSQL (solo en instalacion nueva) }
  DbPage := CreateCustomPage(
    wpSelectDir,
    'Base de datos PostgreSQL',
    'Elige cómo configurar la base de datos para CoPlanner.'
  );

  TopY := 4;
  RadioInstallPg := TRadioButton.Create(DbPage);
  RadioInstallPg.Parent := DbPage.Surface;
  RadioInstallPg.Left := 0;
  RadioInstallPg.Top := TopY;
  RadioInstallPg.Width := DbPage.SurfaceWidth;
  RadioInstallPg.Caption := 'Instalar y configurar PostgreSQL automáticamente en este equipo';
  RadioInstallPg.Font.Style := [fsBold];
  RadioInstallPg.OnClick := @OnDbRadioClick;
  TopY := TopY + 22;

  LblAutoPass := TNewStaticText.Create(DbPage);
  LblAutoPass.Parent := DbPage.Surface;
  LblAutoPass.Left := 20;
  LblAutoPass.Top := TopY + 3;
  LblAutoPass.Caption := 'Contraseña de postgres (vacío = generar segura):';
  EdtAutoPass := TPasswordEdit.Create(DbPage);
  EdtAutoPass.Parent := DbPage.Surface;
  EdtAutoPass.Left := 280;
  EdtAutoPass.Top := TopY;
  EdtAutoPass.Width := DbPage.SurfaceWidth - 280;
  TopY := TopY + 34;

  RadioExistingPg := TRadioButton.Create(DbPage);
  RadioExistingPg.Parent := DbPage.Surface;
  RadioExistingPg.Left := 0;
  RadioExistingPg.Top := TopY;
  RadioExistingPg.Width := DbPage.SurfaceWidth;
  RadioExistingPg.Caption := 'Conectar a un servidor PostgreSQL existente (local o en red)';
  RadioExistingPg.Font.Style := [fsBold];
  RadioExistingPg.OnClick := @OnDbRadioClick;
  TopY := TopY + 24;

  LblDbHost := TNewStaticText.Create(DbPage);
  LblDbHost.Parent := DbPage.Surface;
  LblDbHost.Left := 20;
  LblDbHost.Top := TopY + 3;
  LblDbHost.Caption := 'Host:';
  EdtDbHost := TNewEdit.Create(DbPage);
  EdtDbHost.Parent := DbPage.Surface;
  EdtDbHost.Left := 110;
  EdtDbHost.Top := TopY;
  EdtDbHost.Width := 180;
  EdtDbHost.Text := 'localhost';

  LblDbPort := TNewStaticText.Create(DbPage);
  LblDbPort.Parent := DbPage.Surface;
  LblDbPort.Left := 305;
  LblDbPort.Top := TopY + 3;
  LblDbPort.Caption := 'Puerto:';
  EdtDbPort := TNewEdit.Create(DbPage);
  EdtDbPort.Parent := DbPage.Surface;
  EdtDbPort.Left := 350;
  EdtDbPort.Top := TopY;
  EdtDbPort.Width := DbPage.SurfaceWidth - 350;
  EdtDbPort.Text := '5432';
  TopY := TopY + 28;

  LblDbUser := TNewStaticText.Create(DbPage);
  LblDbUser.Parent := DbPage.Surface;
  LblDbUser.Left := 20;
  LblDbUser.Top := TopY + 3;
  LblDbUser.Caption := 'Usuario:';
  EdtDbUser := TNewEdit.Create(DbPage);
  EdtDbUser.Parent := DbPage.Surface;
  EdtDbUser.Left := 110;
  EdtDbUser.Top := TopY;
  EdtDbUser.Width := 180;
  EdtDbUser.Text := 'postgres';

  LblDbName := TNewStaticText.Create(DbPage);
  LblDbName.Parent := DbPage.Surface;
  LblDbName.Left := 305;
  LblDbName.Top := TopY + 3;
  LblDbName.Caption := 'Base:';
  EdtDbName := TNewEdit.Create(DbPage);
  EdtDbName.Parent := DbPage.Surface;
  EdtDbName.Left := 350;
  EdtDbName.Top := TopY;
  EdtDbName.Width := DbPage.SurfaceWidth - 350;
  EdtDbName.Text := 'coplanner';
  TopY := TopY + 28;

  LblDbPass := TNewStaticText.Create(DbPage);
  LblDbPass.Parent := DbPage.Surface;
  LblDbPass.Left := 20;
  LblDbPass.Top := TopY + 3;
  LblDbPass.Caption := 'Contraseña:';
  EdtDbPass := TPasswordEdit.Create(DbPage);
  EdtDbPass.Parent := DbPage.Surface;
  EdtDbPass.Left := 110;
  EdtDbPass.Top := TopY;
  EdtDbPass.Width := DbPage.SurfaceWidth - 110;
  TopY := TopY + 32;

  NoteLbl := TNewStaticText.Create(DbPage);
  NoteLbl.Parent := DbPage.Surface;
  NoteLbl.Left := 0;
  NoteLbl.Top := TopY;
  NoteLbl.Width := DbPage.SurfaceWidth;
  NoteLbl.WordWrap := True;
  if HasLocalPostgres then
  begin
    NoteLbl.Caption := 'Se detectó un servicio PostgreSQL ya instalado en este equipo.';
    RadioExistingPg.Checked := True;
  end
  else
  begin
    NoteLbl.Caption := 'No se detectó PostgreSQL. Se recomienda instalarlo automáticamente (requiere internet solo durante la instalación).';
    RadioInstallPg.Checked := True;
  end;
  UpdateDbFieldState();

  { Pagina 2: Red LAN y opciones de inicio }
  NetPage := CreateCustomPage(
    DbPage.ID,
    'Red local (LAN) y rutina persistente',
    'CoPlanner se abrirá de forma predeterminada en la dirección IP local de este equipo.'
  );

  TopY := 8;
  with TNewStaticText.Create(NetPage) do
  begin
    Parent := NetPage.Surface;
    Left := 0;
    Top := TopY + 3;
    Caption := 'Alias opcional (mDNS):';
  end;
  EdtMdnsHost := TNewEdit.Create(NetPage);
  EdtMdnsHost.Parent := NetPage.Surface;
  EdtMdnsHost.Left := 160;
  EdtMdnsHost.Top := TopY;
  EdtMdnsHost.Width := NetPage.SurfaceWidth - 160;
  EdtMdnsHost.Text := 'coplanner.local';
  TopY := TopY + 30;

  with TNewStaticText.Create(NetPage) do
  begin
    Parent := NetPage.Surface;
    Left := 0;
    Top := TopY + 3;
    Caption := 'Puerto de respaldo HTTP:';
  end;
  EdtAppPort := TNewEdit.Create(NetPage);
  EdtAppPort.Parent := NetPage.Surface;
  EdtAppPort.Left := 160;
  EdtAppPort.Top := TopY;
  EdtAppPort.Width := 100;
  EdtAppPort.Text := '3000';
  TopY := TopY + 40;

  ChkAutostart := TNewCheckBox.Create(NetPage);
  ChkAutostart.Parent := NetPage.Surface;
  ChkAutostart.Left := 0;
  ChkAutostart.Top := TopY;
  ChkAutostart.Width := NetPage.SurfaceWidth;
  ChkAutostart.Caption := 'Iniciar CoPlanner automáticamente al entrar a Windows (bandeja, sin CMD)';
  ChkAutostart.Checked := True;
  TopY := TopY + 26;

  ChkFirewall := TNewCheckBox.Create(NetPage);
  ChkFirewall.Parent := NetPage.Surface;
  ChkFirewall.Left := 0;
  ChkFirewall.Top := TopY;
  ChkFirewall.Width := NetPage.SurfaceWidth;
  ChkFirewall.Caption := 'Configurar reglas de Firewall para acceso desde la red local (TCP 80, puerto y mDNS)';
  ChkFirewall.Checked := True;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := False;
  if (PageID = DbPage.ID) and IsUpgrade then
    Result := True;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  PortNum: Integer;
begin
  Result := True;

  if (CurPageID = DbPage.ID) and RadioExistingPg.Checked then
  begin
    if Trim(EdtDbHost.Text) = '' then
    begin
      MsgBox('Ingresa el host del servidor PostgreSQL (por ejemplo, localhost).', mbError, MB_OK);
      WizardForm.ActiveControl := EdtDbHost;
      Result := False;
      Exit;
    end;

    PortNum := StrToIntDef(Trim(EdtDbPort.Text), -1);
    if (PortNum < 1) or (PortNum > 65535) then
    begin
      MsgBox('Ingresa un puerto válido para PostgreSQL (entre 1 y 65535).', mbError, MB_OK);
      WizardForm.ActiveControl := EdtDbPort;
      Result := False;
      Exit;
    end;

    if Trim(EdtDbUser.Text) = '' then
    begin
      MsgBox('Ingresa el usuario de PostgreSQL (por ejemplo, postgres).', mbError, MB_OK);
      WizardForm.ActiveControl := EdtDbUser;
      Result := False;
      Exit;
    end;

    if Trim(EdtDbName.Text) = '' then
    begin
      MsgBox('Ingresa el nombre de la base de datos (por ejemplo, coplanner).', mbError, MB_OK);
      WizardForm.ActiveControl := EdtDbName;
      Result := False;
      Exit;
    end;

    if EdtDbPass.Text = '' then
    begin
      if MsgBox(
           'No ingresaste ninguna contraseña para el usuario "' + Trim(EdtDbUser.Text) + '".' + #13#10 + #13#10 +
           'PostgreSQL en Windows normalmente requiere contraseña (autenticación SCRAM-SHA-256). Si continúas sin contraseña, la conexión fallará a menos que el servidor permita acceso sin clave (trust).' + #13#10 + #13#10 +
           '¿Deseas continuar sin contraseña de todos modos?',
           mbConfirmation,
           MB_YESNO or MB_DEFBUTTON2
         ) <> IDYES then
      begin
        WizardForm.ActiveControl := EdtDbPass;
        Result := False;
        Exit;
      end;
    end;
  end
  else if CurPageID = NetPage.ID then
  begin
    if Trim(EdtMdnsHost.Text) = '' then
    begin
      MsgBox('Ingresa un nombre local mDNS válido (por ejemplo, coplanner.local).', mbError, MB_OK);
      WizardForm.ActiveControl := EdtMdnsHost;
      Result := False;
      Exit;
    end;

    PortNum := StrToIntDef(Trim(EdtAppPort.Text), -1);
    if (PortNum < 1) or (PortNum > 65535) then
    begin
      MsgBox('Ingresa un puerto HTTP de respaldo válido (entre 1 y 65535).', mbError, MB_OK);
      WizardForm.ActiveControl := EdtAppPort;
      Result := False;
      Exit;
    end;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  StopScript: String;
  ResultCode: Integer;
begin
  Result := '';
  StopScript := ExpandConstant('{app}\runtime\stop-coplanner.ps1');
  if FileExists(StopScript) then
  begin
    Exec(
      'powershell.exe',
      '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + StopScript + '"',
      '',
      SW_HIDE,
      ewWaitUntilTerminated,
      ResultCode
    );
  end;
end;

function QuotePs(S: String): String;
begin
  StringChangeEx(S, '"', '""', True);
  Result := '"' + S + '"';
end;

function CanLaunchAfterInstall(): Boolean;
begin
  Result := ProvisionSucceeded;
end;

function BuildProvisionArgs(PassFile: String): String;
var
  Mode, AppDir, ScriptPath: String;
begin
  AppDir := ExpandConstant('{app}');
  ScriptPath := AppDir + '\installer\provision.ps1';

  if IsUpgrade then
    Mode := 'keep'
  else if RadioInstallPg.Checked then
    Mode := 'install'
  else
    Mode := 'existing';

  Result := '-NoProfile -ExecutionPolicy Bypass -File ' + QuotePs(ScriptPath) +
            ' -AppDir ' + QuotePs(AppDir) +
            ' -DbMode ' + Mode +
            ' -DbHost ' + QuotePs(Trim(EdtDbHost.Text)) +
            ' -DbPort ' + Trim(EdtDbPort.Text) +
            ' -DbUser ' + QuotePs(Trim(EdtDbUser.Text)) +
            ' -DbName ' + QuotePs(Trim(EdtDbName.Text)) +
            ' -AppPort ' + Trim(EdtAppPort.Text) +
            ' -MdnsHost ' + QuotePs(Trim(EdtMdnsHost.Text));

  if PassFile <> '' then
    Result := Result + ' -DbPasswordFile ' + QuotePs(PassFile);
  if ChkAutostart.Checked then
    Result := Result + ' -EnableAutostart';
  if ChkFirewall.Checked then
    Result := Result + ' -ConfigureFirewall';
end;

function ReadInstallErrorSummary(): String;
var
  ErrFile: String;
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := '';
  ErrFile := ExpandConstant('{commonappdata}\CoPlanner\logs\install-error.txt');
  if FileExists(ErrFile) and LoadStringsFromFile(ErrFile, Lines) then
  begin
    for I := 0 to GetArrayLength(Lines) - 1 do
    begin
      if Result <> '' then
        Result := Result + #13#10;
      Result := Result + Lines[I];
    end;
  end;
  Result := Trim(Result);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  PassVal, TempPassFile, Params, ErrDetail, LogPath: String;
  PassLines: TArrayOfString;
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    WizardForm.StatusLabel.Caption := 'Instalando dependencias y configurando el servidor de CoPlanner...';

    if IsUpgrade then
      PassVal := ''
    else if RadioInstallPg.Checked then
      PassVal := EdtAutoPass.Text
    else
      PassVal := EdtDbPass.Text;

    TempPassFile := '';
    if PassVal <> '' then
    begin
      TempPassFile := ExpandConstant('{tmp}\coplanner-dbpass.tmp');
      SetArrayLength(PassLines, 1);
      PassLines[0] := PassVal;
      SaveStringsToUTF8FileWithoutBOM(TempPassFile, PassLines, False);
    end;

    Params := BuildProvisionArgs(TempPassFile);
    ResultCode := 1;
    Exec('powershell.exe', Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

    if (TempPassFile <> '') and FileExists(TempPassFile) then
      DeleteFile(TempPassFile);

    ProvisionSucceeded := (ResultCode = 0);
    if not ProvisionSucceeded then
    begin
      ErrDetail := ReadInstallErrorSummary();
      LogPath := ExpandConstant('{commonappdata}\CoPlanner\logs\install.log');
      if ErrDetail = '' then
        ErrDetail := 'El asistente de configuración finalizó con código ' + IntToStr(ResultCode) + '.';

      MsgBox(
        'CoPlanner se copió en el equipo, pero no se pudo completar la configuración del servidor:' + #13#10 + #13#10 +
        ErrDetail + #13#10 + #13#10 +
        'Registro detallado: ' + LogPath + #13#10 +
        'Vuelve a ejecutar el instalador para corregir la configuración de PostgreSQL.',
        mbError,
        MB_OK
      );
    end;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpFinished) and (not ProvisionSucceeded) then
  begin
    WizardForm.FinishedLabel.Caption :=
      'Los archivos de CoPlanner se copiaron correctamente, pero falló la configuración de la base de datos.' + #13#10 + #13#10 +
      'No se iniciará el servidor hasta completar la conexión. Vuelve a ejecutar el instalador para ingresar las credenciales correctas de PostgreSQL.' + #13#10 + #13#10 +
      'Registro: ' + ExpandConstant('{commonappdata}\CoPlanner\logs\install.log');
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  CleanupScript, Params: String;
  ResultCode: Integer;
begin
  if CurUninstallStep = usUninstall then
  begin
    CleanupScript := ExpandConstant('{app}\installer\uninstall-cleanup.ps1');
    if FileExists(CleanupScript) then
    begin
      Params := '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + CleanupScript + '" -AppDir "' + ExpandConstant('{app}') + '"';
      if (not UninstallSilent) and
         (MsgBox(
           '¿Deseas eliminar también la configuración y los archivos subidos en C:\ProgramData\CoPlanner?' + #13#10 +
           '(La base de datos PostgreSQL no se eliminará.)',
           mbConfirmation,
           MB_YESNO or MB_DEFBUTTON2
         ) = IDYES) then
      begin
        Params := Params + ' -RemoveData';
      end;
      Exec('powershell.exe', Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    end;
  end;
end;
