# Nivel rapido de pruebas (<3 min): tsc, guarda de privacidad, bateria de propiedades del reparto y los tests marcados `rapido`
# (mapa, reparto, carga; lista en tests/rapidos.txt). La bateria completa dura 13-105 min: esta es la de antes de cada commit.
$ErrorActionPreference = 'Continue'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
$fallos = @()
function Paso($nombre, [scriptblock]$cmd) {
  $t = Get-Date
  & $cmd
  $ok = ($LASTEXITCODE -eq 0)
  '{0,-28} {1} {2:n0} s' -f $nombre, $(if ($ok) { 'OK   ' } else { 'FALLA' }), ((Get-Date) - $t).TotalSeconds
  if (-not $ok) { $script:fallos += $nombre }
}
$t0 = Get-Date
Paso 'tsc' { Push-Location frontend; npx tsc --noEmit -p . ; $c = $LASTEXITCODE; Pop-Location; $global:LASTEXITCODE = $c }
Paso 'privacidad' { python scripts/check_repo_privacy.py }
Paso 'propiedades del reparto' { python -m pytest tests/test_propiedades_reparto_19_12.py -q -n0 -p no:cacheprovider }
Paso 'tests rapidos (-m rapido)' { python -m pytest -m rapido -q -n 2 -p no:cacheprovider }
'TOTAL {0:n0} s' -f ((Get-Date) - $t0).TotalSeconds
if ($fallos.Count) { 'FALLAN: ' + ($fallos -join ', '); exit 1 }
exit 0
