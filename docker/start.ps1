# TestForge Docker Launcher
# Run this on any machine that has Docker Desktop installed

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  TestForge - Docker Launcher" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check Docker is running
$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) {
    Write-Host "ERROR: Docker not found." -ForegroundColor Red
    Write-Host "Install Docker Desktop from https://www.docker.com/products/docker-desktop/" -ForegroundColor Yellow
    pause; exit 1
}

$dockerRunning = docker info 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Docker Desktop is not running. Please start it first." -ForegroundColor Red
    pause; exit 1
}

Write-Host "Docker is running." -ForegroundColor Green

# Go to project root (one folder up from docker/)
Set-Location "$PSScriptRoot\.."

# First time vs returning user
$volumeExists = docker volume ls --filter "name=testforge-ollama-models" -q
if ($volumeExists) {
    Write-Host "Models already downloaded. Starting quickly..." -ForegroundColor Green
} else {
    Write-Host "First run detected." -ForegroundColor Yellow
    Write-Host "Models will download (~5.8 GB). This takes 5-15 minutes once." -ForegroundColor Yellow
    Write-Host "After that, every start takes under 30 seconds." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Starting all services..." -ForegroundColor Cyan
docker compose up --build -d

Write-Host ""
Write-Host "Waiting for app to be ready..." -ForegroundColor Yellow
$retries = 0
do {
    Start-Sleep -Seconds 3
    $retries++
    $response = try { Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop } catch { $null }
} while (-not $response -and $retries -lt 20)

if ($response) {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "  TestForge is running!" -ForegroundColor Green
    Write-Host "  Open: http://localhost:3000" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
    Start-Process "http://localhost:3000"
} else {
    Write-Host "App is starting (models may still be downloading)." -ForegroundColor Yellow
    Write-Host "Open http://localhost:3000 in a minute." -ForegroundColor Yellow
}
