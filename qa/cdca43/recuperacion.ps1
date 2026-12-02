param(
  [Parameter(Mandatory=$true)]
  [ValidateSet('Preparar','ValidarFlujos','Respaldar','VerificarRestauracion','SimularFallo','Recuperar','VerificarFlujos','Estado')]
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
    try {
      Componer @('exec','-T','backend','node','--input-type=module','-e',"const r=await fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(2000)});if(!r.ok||(await r.json()).status!=='ok')process.exit(1);") | Out-Null
      $ok=$true;break
    } catch {}
    Start-Sleep -Seconds 1
  }
  if (!$ok) { throw 'El backend QA no responde; no se declara recuperado.' }
  Componer @('exec','-T','postgres','psql','-U','rutaec_qa','-d','rutaec_cdca43_qa','-v','ON_ERROR_STOP=1','-Atc','SELECT 1') | Out-Null
  Componer @('exec','-T','backend','node','--import','tsx','--input-type=module','-e','import { prisma } from "./src/lib/prisma.ts"; await prisma.$queryRaw`SELECT 1`; await prisma.$disconnect();') | Out-Null
}
function Conteos([string]$Servicio,[string]$BaseDatos) {
  $sql="SELECT json_build_object('usuarios',(SELECT count(*) FROM rutaec.usuarios),'viajes',(SELECT count(*) FROM rutaec.viajes),'compras',(SELECT count(*) FROM rutaec.compras),'pagos',(SELECT count(*) FROM rutaec.pagos),'boletos',(SELECT count(*) FROM rutaec.boletos))::text"
  return (Componer @('exec','-T',$Servicio,'psql','-U','rutaec_qa','-d',$BaseDatos,'-v','ON_ERROR_STOP=1','-Atc',$sql) | Out-String).Trim()
}
function Huellas([string]$Servicio,[string]$BaseDatos) {
  $sql = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'huellas.sql') -Raw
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
  'ValidarFlujos' {
    ComprobarSalud
    $json=(Componer @('exec','-T','backend','node','--import','tsx','scripts/validar-recuperacion-qa.ts','preparar') | Out-String).Trim()
    $flujo=$json | ConvertFrom-Json
    if($flujo.resultado -ne 'CORRECTO') { throw 'La línea base funcional no pasó.' }
    $json | Set-Content -LiteralPath (Join-Path $salida 'flujos-antes.json') -Encoding utf8
    Registrar 'flujos_criticos_validados_antes' $flujo
  }
  'Respaldar' {
    if (Test-Path -LiteralPath $respaldo) { throw 'El respaldo inicial ya existe; no sobrescribir.' }
    if (!(Test-Path -LiteralPath (Join-Path $salida 'flujos-antes.json'))) { throw 'Primero validar login, viaje, reserva, pago demo y boleto en QA.' }
    ComprobarSalud
    Componer @('exec','-T','postgres','pg_dump','-U','rutaec_qa','-d','rutaec_cdca43_qa','-Fc','-f','/tmp/cdca43-respaldo.dump')
    Componer @('cp','postgres:/tmp/cdca43-respaldo.dump',$respaldo)
    $cuentas=Conteos 'postgres' 'rutaec_cdca43_qa'
    @{conteos=$cuentas;huellas=(Huellas 'postgres' 'rutaec_cdca43_qa');sha256=(Get-FileHash -LiteralPath $respaldo -Algorithm SHA256).Hash} | ConvertTo-Json |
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
    $huellas=Huellas 'restauracion' 'rutaec_cdca43_restauracion'
    if ($huellas -ne $datos.huellas) { throw 'Cambió el contenido crítico o estructura al restaurar. No continuar.' }
    @{sha256=$datos.sha256;conteos=$cuentas;huellas=$huellas;fecha_utc=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json |
      Set-Content -LiteralPath $pruebaRestauracion -Encoding utf8
    Registrar 'restauracion_qa_comprobada_por_conteos_y_huellas' @{conteos=$cuentas;huellas=$huellas}
  }
  'SimularFallo' {
    if ($Autorizacion.Trim().Length -lt 10) { throw 'Indica la referencia de autorización explícita del ejercicio en Jira.' }
    if (!(Test-Path -LiteralPath $pruebaRestauracion)) { throw 'Primero comprobar la restauración en la segunda base QA.' }
    $restaurado=Get-Content -LiteralPath $pruebaRestauracion -Raw | ConvertFrom-Json
    if ((Get-FileHash -LiteralPath $respaldo -Algorithm SHA256).Hash -ne $restaurado.sha256) { throw 'El respaldo ya no coincide con la restauración comprobada.' }
    ComprobarSalud
    $cuentas=Conteos 'postgres' 'rutaec_cdca43_qa'
    if ($cuentas -ne $restaurado.conteos) { throw 'Cambió la base después del respaldo: revisar antes de simular.' }
    if ((Huellas 'postgres' 'rutaec_cdca43_qa') -ne $restaurado.huellas) { throw 'Cambió el contenido después del respaldo. No simular.' }
    $inicioFallo=[DateTime]::UtcNow.ToString('o')
    Registrar 'inicio_fallo_controlado' @{autorizacion=$Autorizacion;imagen=$inventario.imagen}
    Componer @('up','-d','--no-deps','--force-recreate','backend') -ConFallo
    Start-Sleep -Seconds 2
    $id=(Componer @('ps','-a','-q','backend') -ConFallo | Out-String).Trim()
    $codigo=(DockerQA @('inspect','--format','{{.State.ExitCode}}',$id) | Out-String).Trim()
    if ($codigo -ne '43') { throw 'No se observó el fallo controlado esperado; revisar la copia QA.' }
    @{inicio_fallo_utc=$inicioFallo;observado_utc=[DateTime]::UtcNow.ToString('o');salida=$codigo;autorizacion=$Autorizacion} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $salida 'fallo-observado.json') -Encoding utf8
    Registrar 'fallo_controlado_observado' @{salida=$codigo}
  }
  'Recuperar' {
    if (!(Test-Path -LiteralPath (Join-Path $salida 'fallo-observado.json'))) { throw 'No se registró un fallo simulado observado; no declarar recuperación.' }
    Componer @('up','-d','--no-deps','--force-recreate','backend');ComprobarSalud
    $datos=Get-Content -LiteralPath (Join-Path $salida 'respaldo.json') -Raw | ConvertFrom-Json
    $cuentas=Conteos 'postgres' 'rutaec_cdca43_qa'
    if ($cuentas -ne $datos.conteos) { throw 'Backend responde pero cambiaron conteos. No declarar éxito funcional.' }
    if ((Huellas 'postgres' 'rutaec_cdca43_qa') -ne $datos.huellas) { throw 'Backend responde pero cambió contenido crítico o estructura.' }
    $falloRegistrado=Get-Content -LiteralPath (Join-Path $salida 'fallo-observado.json') -Raw | ConvertFrom-Json
    # PowerShell reciente deserializa ISO como DateTime. Evitar reconvertirlo a texto sin zona.
    $inicioRegistrado = $falloRegistrado.inicio_fallo_utc
    $inicioUtc = if ($inicioRegistrado -is [DateTime]) {
      $inicioRegistrado.ToUniversalTime()
    } else {
      [DateTimeOffset]::Parse($inicioRegistrado,[Globalization.CultureInfo]::InvariantCulture).UtcDateTime
    }
    $momento=[DateTime]::UtcNow
    $duracion=($momento-$inicioUtc).TotalSeconds
    if ($duracion -lt 0) { throw 'El tiempo de recuperación precede al inicio del fallo registrado.' }
    $medicion=@{imagen=$inventario.imagen;conteos=$cuentas;recuperado_utc=$momento.ToString('o');indisponibilidad_maxima_segundos=$duracion}
    $medicion | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $salida 'recuperacion.json') -Encoding utf8
    Registrar 'arranque_conteos_y_huellas_recuperados_no_es_aprobacion_qa' $medicion
  }
  'VerificarFlujos' {
    if (!(Test-Path -LiteralPath (Join-Path $salida 'recuperacion.json'))) { throw 'Primero recuperar y comprobar el backend QA.' }
    ComprobarSalud
    $json=(Componer @('exec','-T','backend','node','--import','tsx','scripts/validar-recuperacion-qa.ts','verificar') | Out-String).Trim()
    $flujo=$json | ConvertFrom-Json
    if($flujo.resultado -ne 'CORRECTO') { throw 'La verificación funcional posterior no pasó.' }
    $json | Set-Content -LiteralPath (Join-Path $salida 'flujos-despues.json') -Encoding utf8
    Registrar 'flujos_criticos_validados_despues_no_es_aprobacion_qa' $flujo
  }
}
