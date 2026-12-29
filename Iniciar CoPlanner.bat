@echo off
chcp 65001 >nul
title CoPlanner Server
cd /d "%~dp0"

set "PORT=3000"
set "LAN_IP=127.0.0.1"
set "URL=http://%LAN_IP%"
set "FALLBACK_URL=http://%LAN_IP%:%PORT%"
set "MODE=%~1"

echo ============================================
echo   CoPlanner - Servidor Local / LAN
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :NO_NODE

if not exist "node_modules" goto :INSTALL_DEPS
goto :DEPS_READY

:NO_NODE
echo [ERROR] Node.js no esta instalado o no esta en el PATH.
echo Instala Node.js LTS desde https://nodejs.org e intenta de nuevo.
echo.
pause
exit /b 1

:INSTALL_DEPS
echo [INFO] Instalando dependencias por primera vez...
call npm.cmd install
if errorlevel 1 goto :INSTALL_FAIL
goto :DEPS_READY

:INSTALL_FAIL
echo [ERROR] No se pudieron instalar las dependencias.
pause
exit /b 1

:DEPS_READY
if /I "%MODE%"=="check" goto :CHECK_BUILD
if not exist ".env.local" goto :NO_ENV
findstr /b /c:"DATABASE_URL=" ".env.local" >nul 2>nul
if errorlevel 1 goto :NO_ENV

for /f "usebackq tokens=1,* delims==" %%A in (".env.local") do if /I "%%A"=="PORT" set "PORT=%%B"
set "LAN_IP="
for /f "usebackq delims=" %%I in (`node --input-type=module -e "import { getPrimaryLanIPv4 } from './scripts/mdns-protocol.mjs'; const ip = getPrimaryLanIPv4(); console.log(ip ? ip : '127.0.0.1');"`) do set "LAN_IP=%%I"
if not defined LAN_IP set "LAN_IP=127.0.0.1"
set "URL=http://%LAN_IP%"
set "FALLBACK_URL=http://%LAN_IP%:%PORT%"

netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>nul
if not errorlevel 1 goto :ALREADY_RUNNING

echo [INFO] Verificando migraciones en PostgreSQL...
call npm.cmd run db:migrate
if errorlevel 1 goto :DB_FAIL

if /I "%MODE%"=="dev" goto :RUN_DEV
goto :CHECK_BUILD

:NO_ENV
echo [INFO] Falta .env.local o DATABASE_URL para PostgreSQL. Ejecutando asistente de configuracion...
echo.
call npm.cmd run setup
if errorlevel 1 goto :INSTALL_FAIL
goto :DEPS_READY

:DB_FAIL
echo.
echo [ERROR] No se pudo conectar o migrar PostgreSQL.
echo Verifica que el servicio PostgreSQL este iniciado y revisa .env.local.
echo Tambien puedes ejecutar "Configurar CoPlanner.bat".
pause
exit /b 1

:ALREADY_RUNNING
echo [INFO] CoPlanner ya esta ejecutandose.
netstat -ano | findstr ":80 " | findstr "LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo Abriendo %URL% ...
  start "" "%URL%"
) else (
  echo Abriendo %FALLBACK_URL% ...
  start "" "%FALLBACK_URL%"
)
echo.
pause
exit /b 0

:RUN_DEV
echo [INFO] Iniciando en modo desarrollo rapido con Turbopack y %URL% ...
if exist ".next\BUILD_ID" rmdir /s /q ".next" >nul 2>nul
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 90; $i++) { Start-Sleep -Milliseconds 1000; try { $h = Invoke-RestMethod 'http://127.0.0.1/api/health' -TimeoutSec 1 -ErrorAction Stop; if ($h.ok) { Start-Process '%URL%'; exit 0 } } catch {}; try { $h2 = Invoke-RestMethod 'http://127.0.0.1:%PORT%/api/health' -TimeoutSec 1 -ErrorAction Stop; if ($h2.ok) { Start-Process '%FALLBACK_URL%'; exit 0 } } catch {} }"
call npm.cmd run dev:lan
if errorlevel 1 goto :SERVER_FAIL
exit /b 0

:CHECK_BUILD
node -e "const fs=require('fs'),p=require('path');const bid='.next/BUILD_ID';if(!fs.existsSync(bid))process.exit(1);const bt=fs.statSync(bid).mtimeMs;function newer(x){if(!fs.existsSync(x))return false;const s=fs.statSync(x);if(s.isDirectory())return fs.readdirSync(x).some(f=>newer(p.join(x,f)));return s.mtimeMs>bt;}const list=['src','db','tailwind.config.ts','next.config.ts','package.json','.env.local'];process.exit(list.some(newer)?1:0);"
if errorlevel 1 goto :BUILD_NEEDED
if /I "%MODE%"=="check" goto :CHECK_OK_UPTODATE
echo [INFO] Compilacion al dia. Arranque instantaneo!
goto :START_PROD

:CHECK_OK_UPTODATE
echo [CHECK] OK - Build al dia.
exit /b 0

:BUILD_NEEDED
if /I "%MODE%"=="check" goto :CHECK_OK_REBUILD
echo [INFO] Cambios detectados. Compilando version optimizada...
call npm.cmd run build
if errorlevel 1 goto :BUILD_FAIL
goto :START_PROD

:CHECK_OK_REBUILD
echo [CHECK] OK - Detecto cambios, requiere build.
exit /b 0

:BUILD_FAIL
echo.
echo [ERROR] Fallo la compilacion.
pause
exit /b 1

:START_PROD
echo.
echo [INFO] Levantando CoPlanner optimizado en red LAN (%URL%)...
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 500; try { $h = Invoke-RestMethod 'http://127.0.0.1/api/health' -TimeoutSec 1 -ErrorAction Stop; if ($h.ok) { Start-Process '%URL%'; exit 0 } } catch {}; try { $h2 = Invoke-RestMethod 'http://127.0.0.1:%PORT%/api/health' -TimeoutSec 1 -ErrorAction Stop; if ($h2.ok) { Start-Process '%FALLBACK_URL%'; exit 0 } } catch {} }"
call npm.cmd run start:lan
if errorlevel 1 goto :SERVER_FAIL
exit /b 0

:SERVER_FAIL
echo.
echo [ERROR] El servidor se detuvo con errores.
pause
exit /b 1
