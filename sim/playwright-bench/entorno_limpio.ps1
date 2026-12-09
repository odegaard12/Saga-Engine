# Servidor del ensayo con la ruta inventada y los jugadores a cero, para los escenarios de fiabilidad (fiabilidad_offline.py).
#   .\entorno_limpio.ps1 [-Jugadores 4] [-Puerto 8790]
# Para el servidor anterior (sólo el uvicorn de sim/ensayo en ese puerto), siembra una carpeta nueva y lo arranca en segundo plano.
param([int]$Jugadores = 4, [int]$Puerto = 8790)
$raiz = (Resolve-Path "$PSScriptRoot\..\..").Path
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match "sim.ensayo.servidor.py.*--puerto $Puerto" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
$datos = Join-Path $env:TEMP ("ens-" + (Get-Date -Format "HHmmss"))
python "$raiz\sim\ensayo\servidor.py" --datos $datos --sembrar --jugadores $Jugadores --semilla 1 | Out-Null
Start-Process python -ArgumentList "`"$raiz\sim\ensayo\servidor.py`"", "--datos", "`"$datos`"", "--puerto", $Puerto -WindowStyle Hidden -RedirectStandardOutput "$datos\servidor.log" -RedirectStandardError "$datos\servidor.err"
for ($i = 0; $i -lt 60; $i++) { try { Invoke-RestMethod "http://127.0.0.1:$Puerto/api/version" -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep 1 } }
$env:SAGA_ENSAYO = $datos
Write-Output $datos
