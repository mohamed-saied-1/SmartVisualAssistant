<#
.SYNOPSIS
  Starts the local API (127.0.0.1:8000) and the web UI (127.0.0.1:5173) in two windows.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\start_smart_visual_assistant.ps1
  powershell -ExecutionPolicy Bypass -File scripts\start_smart_visual_assistant.ps1 -NoBrowser
#>
param(
  [string]$Python = "",
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$ApiPort = 8000
$UiPort = 5173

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

function Test-PortInUse {
  param([int]$Port)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect("127.0.0.1", $Port)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

if (-not (Test-Path (Join-Path $Root "frontend\node_modules"))) {
  throw "frontend\node_modules is missing. Run scripts\setup_smart_visual_assistant.ps1 first."
}
if (Test-PortInUse $ApiPort) { throw "Port $ApiPort is already in use. Close the other program (or an old API window) and try again." }
if (Test-PortInUse $UiPort) { throw "Port $UiPort is already in use. Close the other program (or an old UI window) and try again." }

$Py = Resolve-Python -Requested $Python
Write-Host "Starting API  : http://127.0.0.1:$ApiPort  (window 1)"
Start-Process -FilePath $Py -ArgumentList @("-m", "src.api", "--port", "$ApiPort") -WorkingDirectory $Root | Out-Null

Write-Host "Starting UI   : http://127.0.0.1:$UiPort  (window 2)"
Start-Process -FilePath "cmd.exe" -ArgumentList @("/k", "npm run dev") -WorkingDirectory (Join-Path $Root "frontend") | Out-Null

if (-not $NoBrowser) {
  # Wait for the UI to come up, then open it. The camera still needs your click and permission.
  for ($i = 0; $i -lt 40; $i++) {
    if (Test-PortInUse $UiPort) { break }
    Start-Sleep -Milliseconds 500
  }
  Start-Process "http://127.0.0.1:$UiPort"
}

Write-Host "`nClose the two windows to stop everything. Models load on the first request, so the first detection can take a few seconds."
