<#
.SYNOPSIS
  One-command setup for MochiCut on Windows.

.DESCRIPTION
  Creates .venv, installs Python dependencies, re-uses existing Whisper/Ollama
  models when found, optionally downloads the defaults, then runs the doctor.

.EXAMPLES
  .\setup.ps1
  .\setup.ps1 -ReuseModels "E:\automate video editing\models"
  .\setup.ps1 -SkipModels
#>
param(
  [string]$ReuseModels = "",
  [switch]$SkipModels,
  [string]$WhisperModel = "small",
  [string]$PlannerModel = "qwen3:4b"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $Root

Write-Host ""
Write-Host "  🍡  MochiCut setup" -ForegroundColor Magenta
Write-Host "  -----------------"

# ---- Python check ---------------------------------------------------------
try {
  $pyVersion = & python -c "import sys; print('.'.join(map(str, sys.version_info[:3])))" 2>$null
} catch { $pyVersion = $null }
if (-not $pyVersion -or [version]$pyVersion -lt [version]"3.10.0") {
  Write-Host "Python 3.10+ was not found. Install it from https://www.python.org/downloads/ and tick 'Add python to PATH'." -ForegroundColor Red
  exit 1
}
Write-Host "[ok] Python $pyVersion"

# ---- Virtual environment -------------------------------------------------
$venvPy = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
  Write-Host "Creating .venv ..."
  & python -m venv .venv
  if ($LASTEXITCODE -ne 0) { exit 1 }
}
Write-Host "[ok] .venv"

# ---- Install dependencies (prefer uv, fall back to pip) -----------------
$uv = $null
$cmd = Get-Command uv -ErrorAction SilentlyContinue
if ($cmd) { $uv = $cmd.Source }
if (-not $uv -and (Test-Path (Join-Path $Root "tools\uv\uv.exe"))) { $uv = Join-Path $Root "tools\uv\uv.exe" }

if (-not $uv) {
  Write-Host "Downloading uv (fast Python installer) ..."
  try {
    New-Item -ItemType Directory -Force -Path (Join-Path $Root "tools\uv") | Out-Null
    Invoke-WebRequest -Uri "https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip" -OutFile (Join-Path $Root "tools\uv.zip")
    Expand-Archive -LiteralPath (Join-Path $Root "tools\uv.zip") -DestinationPath (Join-Path $Root "tools\uv") -Force
    $uv = Join-Path $Root "tools\uv\uv.exe"
  } catch { $uv = $null }
}

if ($uv) {
  $env:UV_CACHE_DIR = Join-Path $Root ".uv-cache"
  Write-Host "Installing Python dependencies with uv ..."
  & $uv pip install --python $venvPy -e .
} else {
  Write-Host "Installing Python dependencies with pip ..."
  & $venvPy -m pip install -e .
}
if ($LASTEXITCODE -ne 0) {
  Write-Host "Dependency install failed. Check your internet connection and try again." -ForegroundColor Red
  exit 1
}
Write-Host "[ok] dependencies"

if ($SkipModels) {
  & $venvPy -m mochicut doctor
  exit $LASTEXITCODE
}

# ---- Models ---------------------------------------------------------------
if ($ReuseModels) {
  Write-Host "Reusing local models from $ReuseModels ..."
  & $venvPy -m mochicut setup --reuse-models "$ReuseModels"
} else {
  # auto-detects ./models or ../models
  & $venvPy -m mochicut setup
}

$whisperOk = $false
$wdir = Join-Path $Root "models\whisper"
if (Test-Path $wdir) {
  $found = Get-ChildItem -LiteralPath $wdir -Directory -Filter "models--*" -ErrorAction SilentlyContinue
  if ($found) { $whisperOk = $true }
}
if (-not $whisperOk) {
  Write-Host "Downloading Whisper '$WhisperModel' (about 0.5 GB) ..."
  & $venvPy -m mochicut setup --download-whisper --whisper-model $WhisperModel
}

# Ollama: find existing, or download the portable zip
$ollamaExe = Join-Path $Root "tools\ollama\ollama.exe"
if (-not (Get-Command ollama -ErrorAction SilentlyContinue) -and -not (Test-Path $ollamaExe)) {
  Write-Host "Downloading portable Ollama (about 1.7 GB, one time) ..."
  try {
    New-Item -ItemType Directory -Force -Path (Join-Path $Root "tools\ollama") | Out-Null
    Invoke-WebRequest -Uri "https://github.com/ollama/ollama/releases/download/v0.40.25/ollama-windows-amd64.zip" -OutFile (Join-Path $Root "tools\ollama.zip")
    Expand-Archive -LiteralPath (Join-Path $Root "tools\ollama.zip") -DestinationPath (Join-Path $Root "tools\ollama") -Force
    Remove-Item -LiteralPath (Join-Path $Root "tools\ollama.zip") -Force -ErrorAction SilentlyContinue
  } catch {
    Write-Host "Could not download Ollama: $_" -ForegroundColor Yellow
    Write-Host "You can install it from https://ollama.com/download and run setup again." -ForegroundColor Yellow
  }
}

# Pull the planner model if Ollama is available (idempotent)
if ((Test-Path $ollamaExe) -or (Get-Command ollama -ErrorAction SilentlyContinue)) {
  Write-Host "Pulling planner model '$PlannerModel' (once; about 2.5 GB) ..."
  & $venvPy -m mochicut setup --pull-model $PlannerModel
}

Write-Host ""
& $venvPy -m mochicut doctor
Write-Host ""
Write-Host "Setup finished. Start MochiCut with:  .\run.cmd" -ForegroundColor Green
Write-Host "(or: .\.venv\Scripts\python.exe -m mochicut serve)"
