@echo off
rem First-time setup: checks Docker, asks for your bot token, opens the firewall and starts Coffee.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\coffee.ps1" -Setup
pause
