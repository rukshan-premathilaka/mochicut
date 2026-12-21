# Start MochiCut from PowerShell:  .\run.ps1
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $Root
$py = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { Write-Host 'Run setup first: .\setup.ps1'; exit 1 }
$env:PYTHONUTF8 = '1'
$env:HF_HUB_DISABLE_XET = '1'
$env:OLLAMA_MODELS = Join-Path $Root 'models\ollama'
& $py -m mochicut serve @args
exit $LASTEXITCODE
