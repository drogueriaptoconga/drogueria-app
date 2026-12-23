@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Aplicando migraciones...
node scripts/migrate.js local
if %errorlevel% neq 0 (
  echo.
  echo Hubo un error aplicando migraciones.
  pause
  exit /b 1
)
echo.
echo Migraciones aplicadas correctamente.
pause
