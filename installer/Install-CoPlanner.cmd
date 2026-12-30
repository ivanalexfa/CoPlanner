@echo off
setlocal
title CoPlanner - Instalador Windows
echo Iniciando instalador portable de CoPlanner...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
if errorlevel 1 (
    echo.
    echo La instalacion termino con errores. Revisa el mensaje anterior.
    pause
)
