$ErrorActionPreference = "Stop"

Write-Host "=== Kiểm tra môi trường PDF VIỆT PRO ===" -ForegroundColor Cyan
Set-Location "$PSScriptRoot\..\backend"

if (Test-Path ".venv\Scripts\python.exe") {
    .\.venv\Scripts\python.exe -m pytest -v
} else {
    python -m pytest -v
}
