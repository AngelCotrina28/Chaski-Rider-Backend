param([ValidateSet('Prepare', 'Demo', 'Serve', 'Test')][string]$Action = 'Demo')
$ErrorActionPreference = 'Stop'
$aiPython = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $aiPython)) {
    throw 'Crea primero el entorno .venv e instala requirements.txt, siguiendo README.md.'
}
Push-Location $PSScriptRoot
try {
    $env:OMP_NUM_THREADS = '2'
    switch ($Action) {
        'Prepare' { & $aiPython -m chaski_ai prepare-demo }
        'Demo' { & $aiPython -m chaski_ai demo }
        'Serve' { & $aiPython -m chaski_ai serve }
        'Test' { & $aiPython -m pytest -q }
    }
    if ($LASTEXITCODE -ne 0) { throw "La operación terminó con código $LASTEXITCODE" }
} finally { Pop-Location }
