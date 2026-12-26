@echo off
chcp 65001 >nul
title LASER TAG AR - Servidor local
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [ERROR] No se encontro Node.js en este equipo.
  echo  Instala la version LTS desde https://nodejs.org  y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

echo Iniciando servidor de LASER TAG AR...
echo (Deja esta ventana abierta mientras juegas. Pulsa Ctrl+C para detenerlo.)
echo.
node server.mjs %*
echo.
pause
