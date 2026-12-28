@echo off
chcp 65001 >nul
title CoPlanner - Configuracion Inicial
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :NO_NODE

if not exist "node_modules" goto :INSTALL_DEPS
goto :RUN_WIZARD

:NO_NODE
echo [ERROR] Node.js no esta instalado o no esta en el PATH.
pause
exit /b 1

:INSTALL_DEPS
echo [INFO] Instalando dependencias...
call npm.cmd install
if errorlevel 1 goto :FAIL
goto :RUN_WIZARD

:RUN_WIZARD
call npm.cmd run setup
if errorlevel 1 goto :FAIL
echo.
pause
exit /b 0

:FAIL
echo.
echo [ERROR] La configuracion no pudo completarse.
pause
exit /b 1
