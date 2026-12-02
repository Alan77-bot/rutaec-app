[CmdletBinding(DefaultParameterSetName = 'Actualizar')]
param(
    [Parameter(Mandatory)][ValidateSet('Latacunga','Riobamba','Quito','Guayaquil','Cuenca','Loja')][string]$Destino,
    [Parameter(Mandatory, ParameterSetName='Actualizar')][string]$ArchivoNuevo,
    [Parameter(Mandatory, ParameterSetName='Restaurar')][ValidatePattern('^[0-9a-fA-F-]{36}$')][string]$RespaldoId,
    [Parameter(Mandatory)][ValidateLength(3,120)][string]$Solicitud,
    [Parameter(Mandatory)][ValidateLength(2,120)][string]$Responsable,
    [switch]$ProcedimientoAprobado
)
$ErrorActionPreference = 'Stop'
if (-not $ProcedimientoAprobado) { throw 'Este procedimiento requiere preautorización registrada. Añade -ProcedimientoAprobado únicamente cuando corresponda.' }
$archivosDestino = @{ Latacunga='latacunga.png'; Riobamba='riobamba.jpg'; Quito='quito-aerea.jpg'; Guayaquil='guayaquil.jpg'; Cuenca='cuenca.jpg'; Loja='loja.jpg' }
$raizRutaec = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$directorioImagenes = [IO.Path]::GetFullPath((Join-Path $raizRutaec 'frontend/public/img'))
$objetivoImagen = [IO.Path]::GetFullPath((Join-Path $directorioImagenes $archivosDestino[$Destino]))
if (-not $objetivoImagen.StartsWith($directorioImagenes + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Destino fuera del directorio autorizado.' }
if (-not (Test-Path -LiteralPath $objetivoImagen -PathType Leaf)) { throw 'La imagen original no existe. Este procedimiento solo sustituye destinos ya registrados.' }
$directorioRespaldos = Join-Path $env:LOCALAPPDATA 'RutaEC/respaldos-imagenes-destinos'
[IO.Directory]::CreateDirectory($directorioRespaldos) | Out-Null
$restauracionDe = $null
if ($PSCmdlet.ParameterSetName -eq 'Restaurar') {
    $registroAnterior = Join-Path $directorioRespaldos ($RespaldoId + '.json')
    if (-not (Test-Path -LiteralPath $registroAnterior -PathType Leaf)) { throw 'No se encontró ese respaldo local.' }
    $anterior = Get-Content -LiteralPath $registroAnterior -Raw | ConvertFrom-Json
    if ($anterior.destino -ne $Destino -or $anterior.archivo -ne $archivosDestino[$Destino]) { throw 'Ese respaldo pertenece a otro destino.' }
    $fuenteImagen = Join-Path $directorioRespaldos ($RespaldoId + [IO.Path]::GetExtension($objetivoImagen))
    if (-not (Test-Path -LiteralPath $fuenteImagen -PathType Leaf)) { throw 'Falta el archivo del respaldo.' }
    if ((Get-FileHash -LiteralPath $fuenteImagen -Algorithm SHA256).Hash -ne $anterior.hashAnterior) { throw 'El respaldo no coincide con su huella registrada.' }
    $restauracionDe = $RespaldoId
} else {
    $fuenteImagen = (Resolve-Path -LiteralPath $ArchivoNuevo).Path
}
if ([IO.Path]::GetFullPath($fuenteImagen) -eq $objetivoImagen) { throw 'Selecciona un archivo fuente diferente de la imagen publicada.' }
$fuenteInfo = Get-Item -LiteralPath $fuenteImagen
if ($fuenteInfo.Length -le 0 -or $fuenteInfo.Length -gt 2MB) { throw 'La imagen debe pesar entre 1 byte y 2 MB.' }
$bytes = [IO.File]::ReadAllBytes($fuenteImagen)
$esPng = $bytes.Length -ge 8 -and $bytes[0] -eq 137 -and $bytes[1] -eq 80 -and $bytes[2] -eq 78 -and $bytes[3] -eq 71
$esJpg = $bytes.Length -ge 3 -and $bytes[0] -eq 255 -and $bytes[1] -eq 216 -and $bytes[2] -eq 255
$extensionEsperada = [IO.Path]::GetExtension($objetivoImagen)
if (($extensionEsperada -eq '.png' -and -not $esPng) -or ($extensionEsperada -eq '.jpg' -and -not $esJpg)) { throw "El archivo debe ser realmente $extensionEsperada, no solo cambiar su extensión." }
Add-Type -AssemblyName System.Drawing
$imagen = $null
try {
    $imagen = [Drawing.Image]::FromFile($fuenteImagen)
    if ($imagen.Width -lt 320 -or $imagen.Height -lt 180 -or $imagen.Width -gt 8000 -or $imagen.Height -gt 8000) { throw 'Dimensiones admitidas: mínimo 320 x 180 y máximo 8000 x 8000 píxeles.' }
} finally { if ($null -ne $imagen) { $imagen.Dispose() } }
$operacionId = [Guid]::NewGuid().ToString()
$respaldoArchivo = Join-Path $directorioRespaldos ($operacionId + $extensionEsperada)
$registroArchivo = Join-Path $directorioRespaldos ($operacionId + '.json')
$temporalImagen = Join-Path $directorioImagenes ('.imagen-' + $operacionId + '.tmp')
$hashAnterior = (Get-FileHash -LiteralPath $objetivoImagen -Algorithm SHA256).Hash
$hashNuevo = (Get-FileHash -LiteralPath $fuenteImagen -Algorithm SHA256).Hash
if ($hashAnterior -eq $hashNuevo) { throw 'La imagen ya tiene ese contenido; no se requiere una sustitución.' }
Copy-Item -LiteralPath $objetivoImagen -Destination $respaldoArchivo
if ((Get-FileHash -LiteralPath $respaldoArchivo -Algorithm SHA256).Hash -ne $hashAnterior) { throw 'No se pudo verificar el respaldo. La imagen publicada no se modificó.' }
$registro = [ordered]@{ id=$operacionId; destino=$Destino; archivo=$archivosDestino[$Destino]; solicitud=$Solicitud; responsable=$Responsable; fechaUtc=[DateTime]::UtcNow.ToString('o'); operacion=$(if($restauracionDe){'RESTAURAR'}else{'ACTUALIZAR'}); restauracionDe=$restauracionDe; hashAnterior=$hashAnterior; hashNuevo=$hashNuevo; estado='PREPARADA' }
$registro | ConvertTo-Json | Set-Content -LiteralPath $registroArchivo -Encoding utf8
$sustituida = $false
try {
    Copy-Item -LiteralPath $fuenteImagen -Destination $temporalImagen
    if ((Get-FileHash -LiteralPath $temporalImagen -Algorithm SHA256).Hash -ne $hashNuevo) { throw 'La copia temporal no coincide con la fuente.' }
    if ((Get-FileHash -LiteralPath $objetivoImagen -Algorithm SHA256).Hash -ne $hashAnterior) { throw 'La imagen cambió durante la preparación. Repite el procedimiento para no sobrescribir otro trabajo.' }
    Move-Item -LiteralPath $temporalImagen -Destination $objetivoImagen -Force
    $sustituida = $true
    $registro.estado = 'COMPLETADA'
    $registro | ConvertTo-Json | Set-Content -LiteralPath $registroArchivo -Encoding utf8
} catch {
    if ($sustituida) { Copy-Item -LiteralPath $respaldoArchivo -Destination $objetivoImagen -Force }
    $registro.estado = 'REVERTIDA_POR_ERROR'
    $registro | ConvertTo-Json | Set-Content -LiteralPath $registroArchivo -Encoding utf8
    throw
} finally {
    if (Test-Path -LiteralPath $temporalImagen) { Remove-Item -LiteralPath $temporalImagen }
}
[pscustomobject]@{ Destino=$Destino; Archivo=$objetivoImagen; RespaldoId=$operacionId; Registro=$registroArchivo; Estado='COMPLETADA'; Pendiente='Revisión visual y evidencias del responsable' }
