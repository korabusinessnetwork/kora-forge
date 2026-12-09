@echo off
rem  Kora Forge, o app Ãºnico (Forge + motor de IA grÃ¡tis). Uso: dois cliques.
chcp 65001 >nul
title Kora Forge
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js nao encontrado. Instale o Node 20.19 ou superior e tente de novo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Instalando dependencias, isso roda uma vez...
  call npm ci --ignore-scripts
  if errorlevel 1 (
    echo [!] Falhou a instalacao. Veja INSTALACAO.md.
    pause
    exit /b 1
  )
)

call npm run forge
if errorlevel 1 pause
