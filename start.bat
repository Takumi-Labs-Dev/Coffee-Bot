@echo off
rem Everyday start: refreshes your Wi-Fi address and starts Coffee.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\coffee.ps1"
pause
