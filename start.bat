@echo off
cd /d "%~dp0"
if not exist .env copy .env.example .env >nul
if not exist node_modules (
  echo Abhaengigkeiten werden installiert ...
  call npm install || goto :fehler
)
echo Oberflaeche wird gebaut ...
call npm run build || goto :fehler
start "" cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3210"
node server\src\index.ts
goto :eof
:fehler
echo Start fehlgeschlagen.
pause
