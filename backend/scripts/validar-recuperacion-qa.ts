// CDCA-43: fixture y verificación funcional; nunca ejecutar sobre la aplicación compartida.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma.js';

const fase = process.argv[2];
const url = new URL(process.env.DATABASE_URL || '');
assert.equal(process.env.RUTAEC_ENSAYO_CDC43, '1', 'Requiere el entorno exclusivo del ensayo');
assert.equal(url.hostname, 'postgres');
assert.equal(url.pathname, '/rutaec_cdca43_qa');
assert.equal(process.env.NODE_ENV, 'development');
assert.equal(process.env.TARJETA_MODO_DEMO, 'true');
assert.ok(['preparar', 'verificar'].includes(fase || ''));
const destino = '/var/lib/rutaec/cdca43-flujos.json';
const correo = 'cliente.cdca43@rutaec.test';
const clave = 'SoloQA-CDCA43-2026!'; // Credencial ficticia, solo en la copia sin salida externa.
type Registro = { usuario: string; viaje: string; asiento: string; fecha: string; claveReserva: string; clavePago: string; compra?: string; pago?: string; boleto?: string; verificado?: string; estado?: unknown };
async function guardar(datos: Registro) {
  await mkdir('/var/lib/rutaec', { recursive: true });
  await writeFile(destino, JSON.stringify(datos, null, 2), { mode: 0o600 });
}
async function pedir(ruta: string, cookie = '', cuerpo?: unknown) {
  const r = await fetch(`http://127.0.0.1:3000/api${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { Origin: 'http://localhost:53043', ...(cookie ? { Cookie: cookie } : {}), ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }), signal: AbortSignal.timeout(15000),
  });
  const body = await r.json();
  assert.ok(r.ok, `${ruta}: HTTP ${r.status} ${body.error || 'respuesta inesperada'}`);
  return { r, body };
}
async function login() {
  const { r } = await pedir('/usuarios/login', '', { correo, clave });
  const cookie = r.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'Login no entregó sesión');
  return cookie;
}
async function estado(compra: string) {
  const [c, pagos, boletos, detalles] = await Promise.all([
    prisma.compras.findUniqueOrThrow({ where: { id: compra } }),
    prisma.pagos.findMany({ where: { compra_id: compra }, orderBy: { id: 'asc' } }),
    prisma.boletos.findMany({ where: { compra_id: compra }, orderBy: { id: 'asc' } }),
    prisma.detalle_compra.findMany({ where: { compra_id: compra }, orderBy: { id: 'asc' } }),
  ]);
  assert.equal(c.estado, 'CONFIRMADA'); assert.equal(pagos.length, 1); assert.equal(boletos.length, 1); assert.equal(detalles.length, 1);
  assert.equal(pagos[0]!.estado, 'APROBADO'); assert.equal(pagos[0]!.proveedor, 'DEMO_SIN_COBRO');
  assert.equal(boletos[0]!.estado, 'EMITIDO');
  // Fechas y decimales serializados igual antes y después; no se registran cookies ni tarjetas.
  return JSON.parse(JSON.stringify({ compra: c, pagos, boletos, detalles }));
}
async function consultarViaje(d: Registro, cookie: string) {
  const { body } = await pedir('/reservas/viajes?' + new URLSearchParams({ origen: 'Ambato', destino: 'Quito', fecha: d.fecha }), cookie);
  assert.ok(JSON.stringify(body).includes(d.viaje), 'El viaje de referencia no aparece en la consulta pública');
}
async function pagar(d: Registro, cookie: string) {
  const { body } = await pedir('/pagos/tarjeta-demo', cookie, { compraId: d.compra, claveIdempotencia: d.clavePago, numero: '4242424242424242', titular: 'QA Sin Cobro', vencimiento: '12/35', codigoSeguridad: '123', resultado: 'APROBADO' });
  assert.equal(body.modoDemo, true); assert.equal(body.estado, 'APROBADO');
}
try {
  let registro: Registro | undefined;
  try { registro = JSON.parse(await readFile(destino, 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  if (fase === 'preparar') {
    assert.ok(!registro?.verificado, 'La línea base funcional ya está validada; no sobrescribir');
    if (!registro) {
      const usuario = await prisma.usuarios.upsert({ where: { id: '43434343-4343-4343-8343-434343434343' }, update: {}, create: { id: '43434343-4343-4343-8343-434343434343', correo, nombres: 'Cliente', apellidos: 'Simulación QA', tipo_documento: 'OTRO', numero_documento: 'QA-CDCA43', telefono: '0990000000', password_hash: await bcrypt.hash(clave, 12), correo_verificado_en: new Date(), roles_globales: { create: { rol: 'CLIENTE' } } } });
      const viaje = await prisma.viajes.findFirst({ where: { cooperativas: { ruc: '9990000000001' }, estado: 'PUBLICADO', agenda_bus: { inicio: { gt: new Date(Date.now() + 86400000) } } }, orderBy: { cierre_ventas: 'asc' }, include: { agenda_bus: true } });
      assert.ok(viaje, 'Faltan viajes ficticios futuros');
      const asiento = await prisma.asientos_viaje.findFirst({ where: { viaje_id: viaje.id, vendible: true, categoria: 'NORMAL' }, orderBy: { numero: 'asc' } });
      assert.ok(asiento, 'Falta el asiento sintético');
      registro = { usuario: usuario.id, viaje: viaje.id, asiento: asiento.id, fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(viaje.agenda_bus.inicio), claveReserva: randomUUID(), clavePago: randomUUID() };
      await guardar(registro); // Conserva claves ante un reintento del ensayo.
    }
    const cookie = await login();
    await consultarViaje(registro, cookie);
    const solicitud = { viajeId: registro.viaje, origen: 'Ambato', destino: 'Quito', claveIdempotencia: registro.claveReserva, pasajeros: [{ asientoId: registro.asiento, nombres: 'Pasajero QA', apellidos: 'Sin valor comercial', tipoDocumento: 'PASAPORTE', paisDocumento: 'EC', documento: 'QA43PASAJERO', fechaNacimiento: '1990-01-01' }] };
    const { body } = await pedir('/reservas/compras', cookie, solicitud);
    registro.compra = body.datos.id;
    await guardar(registro);
    assert.equal((await pedir('/reservas/compras', cookie, solicitud)).body.datos.id, registro.compra, 'Reserva no idempotente');
    await pagar(registro, cookie); await pagar(registro, cookie);
    const datos = await estado(registro.compra!);
    registro.pago = datos.pagos[0].id; registro.boleto = datos.boletos[0].id; registro.estado = datos; registro.verificado = new Date().toISOString();
    await guardar(registro);
  } else {
    assert.ok(registro?.verificado && registro.compra && registro.boleto, 'Falta línea base funcional');
    const cookie = await login(); await consultarViaje(registro, cookie);
    assert.equal((await pedir(`/reservas/compras/${registro.compra}`, cookie)).body.datos.estado, 'CONFIRMADA');
    await pagar(registro, cookie); // Mismo intento, no un cobro ni una reserva nuevos.
    assert.deepEqual(await estado(registro.compra), registro.estado, 'Cambió el contenido de la compra de referencia');
  }
  const cookie = await login();
  const documento = await fetch(`http://127.0.0.1:3000/api/boletos/${registro!.boleto}/pdf`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(15000) });
  assert.equal(documento.status, 200); assert.match(documento.headers.get('content-type') || '', /application\/pdf/);
  const pdf = Buffer.from(await documento.arrayBuffer()); assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  console.log(JSON.stringify({ fase, resultado: 'CORRECTO', fecha_utc: new Date().toISOString(), usuario: registro!.usuario, viaje: registro!.viaje, compra: registro!.compra, pago: registro!.pago, boleto: registro!.boleto, pagos: 1, boletos: 1, pdf_bytes: pdf.length, sin_cobro_real: true }));
} finally { await prisma.$disconnect(); }
