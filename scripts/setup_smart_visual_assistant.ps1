<#
.SYNOPSIS
  One-time setup for the Smart Visual Assistant UI (Windows 11 / PowerShell).

.DESCRIPTION
  - installs ONLY the small UI/API requirements (requirements-ui.txt) into the chosen Python;
  - checks that your existing ML environment (torch, ultralytics, transformers) is present;
  - checks that models\yolo11n.pt exists (it is never downloaded for you);
  - runs "npm install" inside frontend\.
  It does not modify config.yaml, requirements.txt or any model file.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup_smart_visual_assistant.ps1
  powershell -ExecutionPolicy Bypass -File scripts\setup_smart_visual_assistant.ps1 -Python "C:\path\to\venv\Scripts\python.exe"
#>
param(
  [string]$Python = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Resolve-Python {
  param([string]$Requested)
  if ($Requested) { return $Requested }
  foreach ($candidate in @(".venv\Scripts\python.exe", "venv\Scripts\python.exe")) {
    $path = Join-Path $Root $candidate
    if (Test-Path $path) { return $path }
  }
  $cmd = Get-Command python -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  throw "Python was not found. Activate your project virtual environment or pass -Python <path>."
}

$Py = Resolve-Python -Requested $Python
Write-Host "Project root : $Root"
Write-Host "Python       : $Py"
& $Py --version

Write-Host "`n[1/4] Installing UI/API requirements (requirements-ui.txt)..."
& $Py -m pip install -r requirements-ui.txt
if ($LASTEXITCODE -ne 0) { throw "pip install failed." }

Write-Host "`n[2/4] Checking the existing ML environment..."
$check = "import importlib.util as u; missing=[m for m in ('torch','ultralytics','transformers','PIL','yaml') if u.find_spec(m) is None]; print(','.join(missing))"
$missing = (& $Py -c $check).Trim()
if ($missing) {
  Write-Warning "These packages are not installed in this Python: $missing"
  Write-Warning "Install your project's requirements.txt in the same environment (the UI never installs them for you)."
} else {
  Write-Host "OK: torch, ultralytics, transformers, Pillow and PyYAML are available."
}

Write-Host "`n[3/4] Checking model files..."
$checkpoint = Join-Path $Root "models\yolo11n.pt"
if (Test-Path $checkpoint) {
  Write-Host "OK: found $checkpoint"
} else {
  Write-Warning "YOLO checkpoint not found at $checkpoint"
  Write-Warning "Place yolo11n.pt there (or set models.detector in config.yaml). Nothing is downloaded automatically."
}

Write-Host "`n[4/4] Installing frontend packages (npm)..."
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw "Node.js was not found. Install Node.js 18 or newer from https://nodejs.org and re-run." }
Write-Host ("Node " + (& node --version))
Push-Location (Join-Path $Root "frontend")
try {
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
} finally {
  Pop-Location
}

Write-Host "`nSetup finished. Start everything with:"
Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\start_smart_visual_assistant.ps1"
