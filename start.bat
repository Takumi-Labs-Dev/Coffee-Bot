@echo off
cd /d "%~dp0"

if not exist .env (
  copy .env.example .env >nul
  echo Paste your bot token after BOT_TOKEN= in the file that opens, save it, then run start.bat again.
  notepad .env
  exit /b
)

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker Desktop is not running. Open it, wait until it says "Engine running", then try again.
  pause
  exit /b 1
)

docker compose up -d --build
if errorlevel 1 (
  echo Something went wrong. Copy the messages above if you need help.
  pause
  exit /b 1
)

echo.
echo   Coffee is starting. Your dashboard:  http://localhost:3002
echo   Invite link and logs:                docker compose logs coffee
echo.
timeout /t 8 >nul
docker compose logs --tail 20 coffee
start "" http://localhost:3002
pause
