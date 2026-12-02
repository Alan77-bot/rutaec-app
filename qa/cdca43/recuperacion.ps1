param(
  [Parameter(Mandatory=$true)]
  [ValidateSet('Preparar','Respaldar','VerificarRestauracion','SimularFallo','Recuperar','Estado')]
  [string]$Accion,
  [string]$Autorizacion = ''
)
$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$salida = Join-Path $raiz '.qa-cdca43'
$base = Join-Path $PSScriptRoot 'compose.yaml'
$fallo = Join-Path $PSScriptRoot 'compose.fallo.yaml'
$manifiesto = Join-Path $salida 'inventario.json'
$respaldo = Join-Path $salida 'respaldo.dump'
$pruebaRestauracion = Join-Path $salida 'restauracion.json'
$reloj = [Diagnostics.Stopwatch]::StartNew()
function DockerQA([string[]]$Argumentos) {
  & docker @Argumentos
  if ($LASTEXITCODE -ne 0) { throw "Docker devolvió $LASTEXITCODE; se detiene el ejercicio." }
}
function Componer([string[]]$Argumentos, [switch]$ConFallo) {
  $prefijo = @('compose','--project-name','rutaec-cdca43-qa','--file',$base)
  if ($ConFallo) { $prefijo += @('--file',$fallo) }
  DockerQA ($prefijo + $Argumentos)
}
function Registrar([string]$Evento, $Datos) {
  @{ evento=$Evento; fecha_utc=[DateTime]::UtcNow.ToString('o'); segundos=$reloj.Elapsed.TotalSeconds; datos=$Datos } |
    ConvertTo-Json -Depth 8 -Compress | Add-Content -LiteralPath (Join-Path $salida 'eventos.jsonl') -Encoding utf8
}
function EsperarDB([string]$Servicio) {
  for ($i=0; $i -lt 60; $i++) {
    $id = (Componer @('ps','-q',$Servicio) | Out-String).Trim()
    if ($id) {
      $estado = (DockerQA @('inspect','--format','{{.State.Health.Status}}',$id) | Out-String).Trim()
      if ($estado -eq 'healthy') { return }
    }
    Start-Sleep -Seconds 1
  }
  throw "La base QA $Servicio no está saludable. No continúes."
}
function ComprobarSalud {
  $ok=$false
  for ($i=0; $i -lt 45; $i++) {
    try { $r=Invoke-RestMethod -Uri 'http://127.0.0.1:53043/api/health' -TimeoutSec 2; if($r.status -eq 'ok'){$ok=$true;break} } catch {}
    Start-Sleep -Seconds 1
  }
  if (!$ok) { throw 'El backend QA no responde; no se declara recuperado.' }
  Componer @('exec','-T','postgres','psql','-U','rutaec_qa','-d','rutaec_cdca43_qa','-v','ON_ERROR_STOP=1','-Atc','SELECT 1') | Out-Null
  Componer @('exec','-T','backend','node','--import','tsx','-e','import { prisma } from "./src/lib/prisma.ts"; await prisma.$queryRaw`SELECT 1`; await prisma.$disconnect();') | Out-Null
}
function Conteos([string]$Servicio,[string]$BaseDatos) {
  $sql="SELECT json_build_object('usuarios',(SELECT count(*) FROM rutaec.usuarios),'viajes',(SELECT count(*) FROM rutaec.viajes),'compras',(SELECT count(*) FROM rutaec.compras),'pagos',(SELECT count(*) FROM rutaec.pagos),'boletos',(SELECT count(*) FROM rutaec.boletos))::text"
  return (Componer @('exec','-T',$Servicio,'psql','-U','rutaec_qa','-d',$BaseDatos,'-v','ON_ERROR_STOP=1','-Atc',$sql) | Out-String).Trim()
}
New-Item -ItemType Directory -Path $salida -Force | Out-Null
if ($Accion -eq 'Preparar') {
  if (Test-Path -LiteralPath $manifiesto) { throw 'Ya existe un inventario. No sobrescribir la línea base del ensayo.' }
  $previos=(DockerQA @('ps','-a','--filter','label=com.docker.compose.project=rutaec-cdca43-qa','--format','{{.ID}}') | Out-String).Trim()
  $volumenes=(DockerQA @('volume','ls','--filter','label=com.docker.compose.project=rutaec-cdca43-qa','--format','{{.Name}}') | Out-String).Trim()
  if ($previos -or $volumenes) { throw 'Ya hay recursos con el nombre de la copia QA. Revisar inventario; no se reutilizan ni eliminan automáticamente.' }
  $sucio = (& git -C $raiz status --porcelain | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $sucio) { throw 'Se requiere un commit exacto y árbol limpio para construir la copia QA.' }
  $commit = (& git -C $raiz rev-parse HEAD | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo identificar el commit.' }
  $etiqueta="rutaec-cdca43-backend:$commit"
  DockerQA @('build','--tag',$etiqueta,(Join-Path $raiz 'backend'))
  $imagen = (DockerQA @('image','inspect','--format','{{.Id}}',$etiqueta) | Out-String).Trim()
  if ($imagen -notmatch '^sha256:[a-f0-9]{64}$') { throw 'No se pudo fijar la imagen por ID.' }
  $env:RUTAEC_QA_BACKEND_IMAGE=$imagen
  @{commit=$commit;imagen=$imagen;creado_utc=[DateTime]::UtcNow.ToString('o');configuracion=@(Get-FileHash -LiteralPath $base,$fallo,(Join-Path $raiz 'backend/package-lock.json'),(Join-Path $raiz 'backend/prisma/schema.prisma') -Algorithm SHA256 | Select-Object Path,Hash);sql=@(Get-ChildItem (Join-Path $raiz 'database/init') -Filter '*.sql' | Get-FileHash -Algorithm SHA256 | Select-Object Path,Hash)} |
    ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifiesto -Encoding utf8
  Componer @('up','-d','postgres','backend');EsperarDB 'postgres';ComprobarSalud
  Registrar 'entorno_preparado_no_validado_funcionalmente' @{commit=$commit;imagen=$imagen}
  return
}
if (!(Test-Path -LiteralPath $manifiesto)) { throw 'Primero preparar la copia QA.' }
$inventario = Get-Content -LiteralPath $manifiesto -Raw | ConvertFrom-Json
if ($inventario.imagen -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Imagen de inventario inválida.' }
$env:RUTAEC_QA_BACKEND_IMAGE=$inventario.imagen
switch ($Accion) {
  'Estado' { Componer @('ps','-a'); return }
  'Respaldar' {
    if (Test-Path -LiteralPath $respaldo) { throw 'El respaldo inicial ya existe; no sobrescribir.' }
    ComprobarSalud
    Componer @('exec','-T','postgres','pg_dump','-U','rutaec_qa','-d','rutaec_cdca43_qa','-Fc','-f','/tmp/cdca43-respaldo.dump')
    Componer @('cp','postgres:/tmp/cdca43-respaldo.dump',$respaldo)
    $cuentas=Conteos 'postgres' 'rutaec_cdca43_qa'
    @{conteos=$cuentas;sha256=(Get-FileHash -LiteralPath $respaldo -Algorithm SHA256).Hash} | ConvertTo-Json |
      Set-Content -LiteralPath (Join-Path $salida 'respaldo.json') -Encoding utf8
    Registrar 'respaldo_qa_creado' @{conteos=$cuentas}
  }
  'VerificarRestauracion' {
    if (!(Test-Path -LiteralPath $respaldo)) { throw 'Falta el respaldo QA.' }
    $datos=Get-Content -LiteralPath (Join-Path $salida 'respaldo.json') -Raw | ConvertFrom-Json
    if ((Get-FileHash -LiteralPath $respaldo -Algorithm SHA256).Hash -ne $datos.sha256) { throw 'Cambió el respaldo.' }
    Componer @('--profile','restauracion','up','-d','restauracion');EsperarDB 'restauracion'
    Componer @('cp',$respaldo,'restauracion:/tmp/cdca43-respaldo.dump')
    # Sin --clean: no se sobreescribe una restauración existente.
    Componer @('exec','-T','restauracion','pg_restore','-U','rutaec_qa','-d','rutaec_cdca43_restauracion','--exit-on-error','--no-owner','--no-acl','/tmp/cdca43-respaldo.dump')
    $cuentas=Conteos 'restauracion' 'rutaec_cdca43_restauracion'
    if ($cuentas -ne $datos.conteos) { throw 'Los conteos restaurados no coinciden.' }
    @{sha256=$datos.sha256;conteos=$cuentas;fecha_utc=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json |
      Set-Content -LiteralPath $pruebaRestauracion -Encoding utf8
    Registrar 'restauracion_qa_comprobada_por_conteos' @{conteos=$cuentas}
  }
  'SimularFallo' {
    if ($Autorizacion.Trim().Length -lt 10) { throw 'Indica la referencia de autorización explícita del ejercicio en Jira.' }
    if (!(Test-Path -LiteralPath $pruebaRestauracion)) { throw 'Primero comprobar la restauración en la segunda base QA.' }
    $restaurado=Get-Content -LiteralPath $pruebaRestauracion -Raw | ConvertFrom-Json
    if ((Get-FileHash -LiteralPath $respaldo -Algorithm SHA256).Hash -ne $restaurado.sha256) { throw 'El respaldo ya no coincide con la restauración comprobada.' }
    ComprobarSalud
    $cuentas=Conteos 'postgres' 'rutaec_cdca43_qa'
    if ($cuentas -ne $restaurado.conteos) { throw 'Cambió la base después del respaldo: revisar antes de simular.' }
    Registrar 'inicio_fallo_controlado' @{autorizacion=$Autorizacion;imagen=$inventario.imagen}
    Componer @('up','-d','--no-deps','--force-recreate','backend') -ConFallo
    Start-Sleep -Seconds 2
    $id=(Componer @('ps','-a','-q','backend') -ConFallo | Out-String).Trim()
    $codigo=(DockerQA @('inspect','--format','{{.State.ExitCode}}',$id) | Out-String).Trim()
    if ($codigo -ne '43') { throw 'No se observó el fallo controlado esperado; revisar la copia QA.' }
    Registrar 'fallo_controlado_observado' @{salida=$codigo}
  }
  'Recuperar' {
    Componer @('up','-d','--no-deps','--force-recreate','backend');ComprobarSalud
    $datos=Get-Content -LiteralPath (Join-Path $salida 'respaldo.json') -Raw | ConvertFrom-Json
    $cuentas=Conteos 'postgres' 'rutaec_cdca43_qa'
    if ($cuentas -ne $datos.conteos) { throw 'Backend responde pero cambiaron conteos. No declarar éxito funcional.' }
    Registrar 'arranque_y_conteos_recuperados_no_es_aprobacion_qa' @{imagen=$inventario.imagen;conteos=$cuentas}
  }
}
