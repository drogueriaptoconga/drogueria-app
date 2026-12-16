@echo off
setlocal

cd /d "%~dp0.."

if not exist "logs" mkdir "logs"

rem Este PC corresponde a Drogueria Puerto Millo: el espejo va al esquema puerto_millo.
rem dotenv no pisa variables ya definidas, asi que esto gana sobre .env.
set "SUPABASE_SCHEMA=puerto_millo"

set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

echo [%date% %time%] Iniciando sincronizacion con Supabase (esquema puerto_millo) >> "logs\supabase-sync.log"
"%NODE_EXE%" scripts\migrate.js supabase >> "logs\supabase-sync.log" 2>&1
if errorlevel 1 (
  echo [%date% %time%] ERROR aplicando migraciones en Supabase >> "logs\supabase-sync.log"
  echo [%date% %time%] Finalizo con codigo 1 >> "logs\supabase-sync.log"
  endlocal
  exit /b 1
)
"%NODE_EXE%" scripts\sync-to-supabase.js >> "logs\supabase-sync.log" 2>&1
echo [%date% %time%] Finalizo con codigo %ERRORLEVEL% >> "logs\supabase-sync.log"

endlocal
