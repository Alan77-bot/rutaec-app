import assert from "node:assert/strict";
import { it } from "node:test";
import type { AddressInfo } from "node:net";

it("API del rol chofer: sesión, alcance, gestión por el gerente y desactivación", async () => {
  const { prisma } = await import("../../lib/prisma.js");
  const { default: app } = await import("../../app.js");

  const COOP = "550e8400-e29b-41d4-a716-446655440000";
  const USUARIO = "550e8400-e29b-41d4-a716-446655440002";
  const CHOFER = "550e8400-e29b-41d4-a716-446655440003";

  // Membresías activas del usuario de la sesión; vacío = cuenta desactivada.
  let miembros: { rol: string; cooperativa_id: string }[] = [{ rol: "CHOFER", cooperativa_id: COOP }];
  let activoEnCoop = true;
  const revocados: unknown[] = [];

  const restaurar: (() => void)[] = [];
  function sustituir(objeto: unknown, metodo: string, funcion: unknown) {
    const destino = objeto as Record<string, unknown>;
    const original = destino[metodo];
    destino[metodo] = funcion;
    restaurar.push(() => {
      destino[metodo] = original;
    });
  }

  // Se sustituye solo la persistencia: rutas, sesión, alcance, permisos y validación son reales.
  sustituir(prisma.tokens_acceso, "findUnique", async () => ({
    proposito: "REFRESH",
    usuario_id: USUARIO,
    vence_en: new Date(Date.now() + 60000),
  }) as never);
  sustituir(prisma.tokens_acceso, "updateMany", async (args: unknown) => {
    revocados.push(args);
    return { count: 1 } as never;
  });
  sustituir(prisma.usuarios, "findUnique", async () => ({
    id: USUARIO,
    nombres: "Marco",
    apellidos: "Villacres",
    correo: "marco@example.com",
    activo: true,
    correo_verificado_en: new Date(),
    roles_globales: [],
    miembros_cooperativa: miembros,
  }) as never);
  sustituir(prisma.miembros_cooperativa, "findUnique", async (args: { where: { cooperativa_id_usuario_id: { usuario_id: string } } }) => {
    const id = args.where.cooperativa_id_usuario_id.usuario_id;
    if (id === USUARIO) return { rol: "GERENTE", activo: true, cooperativas: { activa: true } } as never;
    if (id === CHOFER) return { rol: "CHOFER", activo: activoEnCoop } as never;
    return null as never;
  });
  sustituir(prisma.miembros_cooperativa, "findMany", async () => [{
    activo: activoEnCoop,
    asignado_en: new Date(),
    usuarios: { id: CHOFER, nombres: "Luis", apellidos: "Paredes", correo: "luis@example.com", telefono: "0991001003", numero_documento: "1799991003", correo_verificado_en: null },
  }] as never);
  sustituir(prisma.miembros_cooperativa, "update", async (args: { data: { activo: boolean } }) => {
    activoEnCoop = args.data.activo;
    return { usuario_id: CHOFER, activo: activoEnCoop } as never;
  });
  sustituir(prisma, "$transaction", async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma) as never);

  const servidor = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => servidor.once("listening", resolve));
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;
  const cookie = `rutaec_sesion=${"a".repeat(64)}`;
  const origen = new URL(process.env.FRONTEND_URL ?? "http://localhost:5173").origin;
  const pedir = (ruta: string, opciones: RequestInit = {}) =>
    fetch(`${base}${ruta}`, { ...opciones, headers: { Cookie: cookie, ...(opciones.headers ?? {}) } });

  try {
    // El chofer entra con su rol y su cooperativa, que salen del servidor.
    const yo = await pedir("/usuarios/yo");
    assert.equal(yo.status, 200);
    const { sesion } = await yo.json();
    assert.equal(sesion.rol, "chofer");
    assert.equal(sesion.coopId, COOP);

    // Fuera de su cuenta y su módulo recibe 403, aunque la ruta solo pida sesión.
    for (const ruta of ["/pagos", "/boletos/mios", "/choferes", "/oficinistas", "/administracion/usuarios"]) {
      const respuesta = await pedir(ruta);
      assert.equal(respuesta.status, 403, ruta);
    }
    assert.match((await (await pedir("/pagos")).json()).error, /chofer no tiene acceso/);
    assert.equal((await pedir("/notificaciones")).status !== 403, true);

    // El gerente ve a sus choferes y puede desactivarlos (exige el origen del frontend).
    miembros = [{ rol: "GERENTE", cooperativa_id: COOP }];
    const lista = await pedir("/choferes");
    assert.equal(lista.status, 200);
    assert.equal((await lista.json()).datos[0].correo_verificado, false);

    const sinOrigen = await pedir(`/choferes/${CHOFER}/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activo: false }),
    });
    assert.equal(sinOrigen.status, 403);

    const desactivar = await pedir(`/choferes/${CHOFER}/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: origen },
      body: JSON.stringify({ activo: false }),
    });
    assert.equal(desactivar.status, 200);
    assert.equal(activoEnCoop, false);
    assert.equal(revocados.length, 1);

    // Un chofer desactivado ya no tiene rol: su sesión deja de servir también por API.
    miembros = [];
    assert.equal((await pedir("/usuarios/yo")).status, 403);
  } finally {
    await new Promise<void>((resolve) => servidor.close(() => resolve()));
    restaurar.reverse().forEach((deshacer) => deshacer());
    await prisma.$disconnect();
  }
});
