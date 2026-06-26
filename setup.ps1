# TestForge - One-click setup script for Windows
# Run this on any new machine: Right-click -> "Run with PowerShell"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  TestForge - Setup Script" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# ── 1. Check Node.js ──────────────────────────────────────────────────────────
Write-Host "[1/5] Checking Node.js..." -ForegroundColor Yellow
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "     Node.js not found. Installing via winget..." -ForegroundColor Red
    winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    $env:PATH = [System.Environment]::GetEnvironmentVariable("PATH","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("PATH","User")
} else {
    Write-Host "     Node.js found: $(node --version)" -ForegroundColor Green
}

# ── 2. Install Ollama ─────────────────────────────────────────────────────────
Write-Host "[2/5] Checking Ollama..." -ForegroundColor Yellow
$ollama = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollama) {
    Write-Host "     Ollama not found. Installing via winget..." -ForegroundColor Red
    winget install Ollama.Ollama --accept-package-agreements --accept-source-agreements
    $env:PATH = [System.Environment]::GetEnvironmentVariable("PATH","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("PATH","User")
} else {
    Write-Host "     Ollama found: $(ollama --version)" -ForegroundColor Green
}

# ── 3. Pull AI models ─────────────────────────────────────────────────────────
Write-Host "[3/5] Checking AI models..." -ForegroundColor Yellow
$models = ollama list 2>&1
if ($models -notmatch "codellama") {
    Write-Host "     Pulling codellama (3.8 GB) — this takes a few minutes..." -ForegroundColor Red
    ollama pull codellama
} else {
    Write-Host "     codellama already installed." -ForegroundColor Green
}
if ($models -notmatch "llama3.2") {
    Write-Host "     Pulling llama3.2:3b (2 GB)..." -ForegroundColor Red
    ollama pull llama3.2:3b
} else {
    Write-Host "     llama3.2:3b already installed." -ForegroundColor Green
}

# ── 4. Install npm dependencies ───────────────────────────────────────────────
Write-Host "[4/5] Installing app dependencies..." -ForegroundColor Yellow
Set-Location $PSScriptRoot
npm install
Write-Host "     Dependencies installed." -ForegroundColor Green

# ── 5. Check .env.local ───────────────────────────────────────────────────────
Write-Host "[5/5] Checking configuration..." -ForegroundColor Yellow
if (-not (Test-Path ".env.local")) {
    @"
# Ollama runs locally - no API key needed
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL_FAST=llama3.2:3b
OLLAMA_MODEL_ACCURATE=codellama
"@ | Out-File -FilePath ".env.local" -Encoding utf8
    Write-Host "     .env.local created." -ForegroundColor Green
} else {
    Write-Host "     .env.local already exists." -ForegroundColor Green
}

# ── Done ──────────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "  Setup complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Starting TestForge..." -ForegroundColor Cyan
Write-Host "  Open http://localhost:3000 in your browser" -ForegroundColor Cyan
Write-Host ""
npm run dev
