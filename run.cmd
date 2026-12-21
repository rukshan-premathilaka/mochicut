@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo MochiCut is not set up yet. Run setup first:
  echo    powershell -ExecutionPolicy Bypass -File setup.ps1
  exit /b 1
)
set "PYTHONUTF8=1"
set "HF_HUB_DISABLE_XET=1"
set "OLLAMA_MODELS=%CD%\models\ollama"
".venv\Scripts\python.exe" -m mochicut serve %*
exit /b %ERRORLEVEL%
