# Starts Coffee on Windows. Run it through setup.bat (first time) or start.bat (every time after).
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads anything else.
param([switch]$Setup)

# 'Continue', not 'Stop': docker writes normal progress to stderr, so exit codes are checked instead.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$envFile = Join-Path $root '.env'
$ruleName = 'Coffee dashboard'

function Fail($message) { Write-Host ''; Write-Host $message -ForegroundColor Red; exit 1 }

function Get-EnvValue($name) {
  if (-not (Test-Path $envFile)) { return '' }
  $line = Get-Content $envFile | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -Last 1
  if (-not $line) { return '' }
  return ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
}

function Set-EnvValue($name, $value) {
  $lines = @(Get-Content $envFile | Where-Object { $_ -notmatch "^\s*$name\s*=" })
  $lines += "$name=$value"
  # WriteAllLines writes UTF-8 without a BOM, which Docker needs.
  [IO.File]::WriteAllLines($envFile, [string[]]$lines)
}

# The Wi-Fi / Ethernet address other devices use to reach this computer.
function Get-LanAddress {
  $found = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
    Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
    Sort-Object @{ Expression = { [bool]$_.NetAdapter.Virtual } }, @{ Expression = { $_.IPv4DefaultGateway[0].RouteMetric + $_.NetIPv4Interface.InterfaceMetric } } |
    Select-Object -First 1
  if (-not $found) { return $null }
  return [pscustomobject]@{ Address = $found.IPv4Address[0].IPAddress; Index = $found.InterfaceIndex }
}

function Test-Docker { docker info *> $null; return ($LASTEXITCODE -eq 0) }

# -- 1. Docker ---------------------------------------------------------------
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Host 'Docker Desktop is not installed.' -ForegroundColor Yellow
  if ((Read-Host 'Install it now? (y/n)') -ne 'y') { Fail 'Coffee needs Docker Desktop. Run setup.bat again when you are ready.' }
  $installer = Join-Path $PSScriptRoot 'install-docker.ps1'
  Write-Host 'The installer opens in a new window. Close that window when it has finished.'
  Start-Process powershell -Verb RunAs -Wait -ArgumentList "-NoExit -NoProfile -ExecutionPolicy Bypass -File `"$installer`""
  Write-Host 'After installing: restart the computer, open Docker Desktop once, then run setup.bat again.'
  exit 0
}

if (-not (Test-Docker)) {
  $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $desktop) {
    Write-Host 'Starting Docker Desktop (this can take a minute or two)...'
    Start-Process $desktop
    for ($i = 0; $i -lt 60 -and -not (Test-Docker); $i++) { Start-Sleep -Seconds 3 }
  }
  if (-not (Test-Docker)) { Fail 'Docker is not running. Open Docker Desktop, wait for "Engine running", then try again.' }
}

# -- 2. Bot token ------------------------------------------------------------
if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $root '.env.example') $envFile }

if (-not (Get-EnvValue 'BOT_TOKEN')) {
  Write-Host ''
  Write-Host 'Get your token: https://discord.com/developers/applications -> your app -> Bot -> Reset Token'
  $token = "$(Read-Host 'Paste your bot token and press Enter')".Trim()
  if (-not $token -or $token -match '\s') { Fail 'That does not look like a bot token. Run setup.bat again.' }
  Set-EnvValue 'BOT_TOKEN' $token
  Write-Host 'Token saved in .env (keep that file private).'
}

# -- 3. Address for other devices --------------------------------------------
$port = Get-EnvValue 'HOST_PORT'
if (-not $port) { $port = '3002' }
$lan = Get-LanAddress
$current = Get-EnvValue 'PUBLIC_URL'
# Refresh an address this script wrote (the router can change it). A custom domain is left alone.
$automatic = -not $current -or $current -match '^http://(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]*(:\d+)?/?$'
if ($automatic) {
  $hostName = 'localhost'
  if ($lan) { $hostName = $lan.Address }
  $current = "http://${hostName}:$port"
  Set-EnvValue 'PUBLIC_URL' $current
}

# -- 4. Windows Firewall -----------------------------------------------------
if ($Setup) {
  Write-Host ''
  Write-Host 'Allowing other devices on your Wi-Fi through Windows Firewall (click Yes if Windows asks)...'
  $command = "Remove-NetFirewallRule -DisplayName '$ruleName' -ErrorAction SilentlyContinue; " +
    "New-NetFirewallRule -DisplayName '$ruleName' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private,Domain -RemoteAddress LocalSubnet | Out-Null"
  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile -Command `"$command`"" -ErrorAction Stop } catch { }
  if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
    Write-Host 'The firewall rule was not added. Other devices may be blocked until you run setup.bat again and click Yes.' -ForegroundColor Yellow
  }
}

# -- 5. Start ----------------------------------------------------------------
Write-Host ''
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { Fail 'Something went wrong. Copy the messages above if you need help.' }

Start-Sleep -Seconds 8
docker compose logs --tail 20 coffee

Write-Host ''
Write-Host 'Coffee is running.' -ForegroundColor Green
Write-Host "  On this computer:        http://localhost:$port"
if ($lan) {
  Write-Host "  Other devices (Wi-Fi):   http://$($lan.Address):$port"
  $network = Get-NetConnectionProfile -InterfaceIndex $lan.Index -ErrorAction SilentlyContinue
  if ($network -and "$($network.NetworkCategory)" -eq 'Public') {
    Write-Host ''
    Write-Host 'Windows treats this network as PUBLIC, so it may block other devices.' -ForegroundColor Yellow
    Write-Host 'If this is your home Wi-Fi: Settings -> Network & internet -> Wi-Fi -> your network -> Private.' -ForegroundColor Yellow
  }
} else {
  Write-Host '  No network found, so only this computer can open it. Connect to Wi-Fi and run start.bat again.' -ForegroundColor Yellow
}
if (-not $automatic) { Write-Host "  Sign-in links use your own PUBLIC_URL: $current" }
Write-Host '  Sign in by typing /dashboard in your Discord server.'
Write-Host ''
Start-Process "http://localhost:$port"
