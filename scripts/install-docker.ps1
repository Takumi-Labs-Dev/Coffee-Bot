# Installs Docker Desktop (and WSL 2, which it needs) on Windows 10/11.
# Right-click PowerShell -> "Run as administrator", then:  .\install-docker.ps1
$ErrorActionPreference = 'Stop'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Please run this in PowerShell as administrator.' -ForegroundColor Red; exit 1 }

if (Get-Command docker -ErrorAction SilentlyContinue) {
  Write-Host "Docker is already installed: $(docker --version)"
} else {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host 'winget is missing. Install "App Installer" from the Microsoft Store, or download Docker Desktop from https://www.docker.com/products/docker-desktop/' -ForegroundColor Red
    exit 1
  }
  Write-Host 'Turning on WSL 2...'
  wsl --install --no-distribution 2>$null
  Write-Host 'Installing Docker Desktop...'
  winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements
  Write-Host ''
  Write-Host 'Docker Desktop is installed. RESTART the laptop now, open Docker Desktop once, accept the terms,' -ForegroundColor Yellow
  Write-Host 'and wait for "Engine running". In its Settings -> General, tick "Start Docker Desktop when you sign in".' -ForegroundColor Yellow
  Write-Host 'Then double-click start.bat (or run: docker compose up -d --build).'
}
