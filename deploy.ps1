param([switch]$OnlyRules)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$cli = Join-Path $PSScriptRoot 'functions/node_modules/firebase-tools/lib/bin/firebase.js'
if (-not (Test-Path -LiteralPath $cli)) { throw 'Instala las dependencias de functions antes de desplegar.' }
$targets = if ($OnlyRules) { 'firestore:rules,storage' } else { 'functions:rider-registration,firestore:rules,storage' }
& node $cli deploy --project chaski-rider --only $targets --non-interactive
if ($LASTEXITCODE -ne 0) { throw 'Firebase no pudo completar el despliegue. Consulta el mensaje anterior.' }

