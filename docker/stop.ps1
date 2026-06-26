# TestForge Docker - Stop all services
Set-Location "$PSScriptRoot\.."
Write-Host "Stopping TestForge..." -ForegroundColor Yellow
docker compose down
Write-Host "Stopped. Models are preserved for next start." -ForegroundColor Green
