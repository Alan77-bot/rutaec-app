import { prisma } from "../../lib/prisma.js";
import { exigir, UUID_FLOTA, validarPlano } from "./flota.validacion.js";

export async function reservarNumeroUnidad(
  solicitudId: unknown,
  sesion: { id: string; coopId: string },
) {
  exigir(
    typeof solicitudId === "string" && UUID_FLOTA.test(solicitudId),
    "Solicitud de número inválida.",
  );
  return prisma.$transaction(async (tx) => {
    const propietario = await tx.$queryRaw<
      any[]
    >`SELECT id FROM rutaec.cooperativas WHERE id=${sesion.coopId}::uuid FOR UPDATE`;
    exigir(propietario.length, "Cooperativa no encontrada.", 404);
    const [previa] = await tx.$queryRaw<
      any[]
    >`SELECT id,cooperativa_id,usuario_id,numero_unidad FROM rutaec.reservas_numeracion_bus WHERE id=${solicitudId}::uuid`;
    if (previa) {
      exigir(
        previa.cooperativa_id === sesion.coopId &&
          previa.usuario_id === sesion.id,
        "La numeración pertenece a otra solicitud.",
        409,
      );
      return { reservaId: previa.id, numeroUnidad: previa.numero_unidad };
    }
    const [fila] = await tx.$queryRaw<
      { siguiente: number }[]
    >`SELECT (COALESCE(MAX(CASE WHEN numero_unidad ~ '^BUS-[0-9]{1,9}$' THEN substring(numero_unidad from 5)::int ELSE 0 END),0)+1)::int AS siguiente FROM (SELECT numero_unidad FROM rutaec.buses WHERE cooperativa_id=${sesion.coopId}::uuid UNION ALL SELECT numero_unidad FROM rutaec.reservas_numeracion_bus WHERE cooperativa_id=${sesion.coopId}::uuid) n`;
    const numeroUnidad = "BUS-" + String(fila!.siguiente).padStart(4, "0");
    await tx.$executeRaw`INSERT INTO rutaec.reservas_numeracion_bus(id,cooperativa_id,usuario_id,numero_unidad) VALUES(${solicitudId}::uuid,${sesion.coopId}::uuid,${sesion.id}::uuid,${numeroUnidad})`;
    return { reservaId: solicitudId, numeroUnidad };
  });
}

// Un único guardado evita unidades creadas a medias al abandonar el asistente.
export async function guardarFlotaCompleta(
  x: any,
  sesion: { id: string; coopId: string },
) {
  exigir(x && typeof x === "object", "Envía los datos del bus.");
  const d = x.bus;
  exigir(d && typeof d === "object", "Completa los datos del bus.");
  for (const campo of ["placa", "color", "marcaChasis", "marcaCarroceria"]) {
    exigir(
      typeof d[campo] === "string" &&
        d[campo].trim().length > 0 &&
        d[campo].trim().length <= 100,
      `Completa ${campo} (hasta 100 caracteres).`,
    );
  }
  exigir(
    /^[A-Z0-9-]{4,15}$/.test(d.placa.trim().toUpperCase()),
    "Placa inválida: utiliza entre 4 y 15 letras, números o guiones.",
  );
  exigir(
    ["CANTONAL", "PROVINCIAL", "REGIONAL"].includes(d.alcance),
    "Selecciona cantonal, provincial o regional.",
  );
  exigir(
    Number.isInteger(d.capacidad) && d.capacidad >= 1 && d.capacidad <= 100,
    "Capacidad: entre 1 y 100 pasajeros.",
  );
  exigir([1, 2].includes(d.pisos), "El bus debe tener uno o dos pisos.");
  exigir(
    d.anio == null ||
      (Number.isInteger(d.anio) &&
        d.anio >= 1950 &&
        d.anio <= new Date().getFullYear() + 1),
    "Año inválido.",
  );
  exigir(
    d.imagenUrl == null ||
      (typeof d.imagenUrl === "string" &&
        d.imagenUrl.length <= 2048 &&
        /^(https?:\/\/|\/)/.test(d.imagenUrl)),
    "URL de imagen inválida.",
  );
  exigir(
    Array.isArray(d.comodidades) &&
      d.comodidades.length <= 100 &&
      d.comodidades.every((c: unknown) => typeof c === "string"),
    "Comodidades inválidas.",
  );
  exigir(
    Array.isArray(x.personal) &&
      x.personal.length <= 100 &&
      x.personal.every(
        (id: unknown) => typeof id === "string" && UUID_FLOTA.test(id),
      ),
    "Personal inválido.",
  );
  exigir(!x.id || UUID_FLOTA.test(x.id), "Bus inválido.");
  exigir(!x.id || (Array.isArray(x.asignacionesEsperadas) && x.asignacionesEsperadas.every((id: unknown) => typeof id === 'string' && UUID_FLOTA.test(id))), 'Recarga la asignación del personal antes de guardar.', 409);

  exigir(
    Number.isInteger(x.version) && x.version >= 0,
    "Versión del plano requerida.",
  );
  const plano = validarPlano(
    x.asientos,
    x.configuraciones,
    d.pisos,
    d.capacidad,
  );
  // Numeración consecutiva por posición, independiente de los huecos y elementos.
  plano.asientos = [...plano.asientos]
    .sort((a, b) => a.piso - b.piso || a.fila - b.fila || a.columna - b.columna)
    .map((a, i) => ({ ...a, numero: String(i + 1) }));
  const solicitados: string[] = [...new Set<string>(x.personal)];
  const coop = sesion.coopId;
  return prisma.$transaction(
    async (tx) => {
      // También serializa el consecutivo por cooperativa: nunca se calcula en el navegador.
      const propietario = await tx.$queryRaw<
        any[]
      >`SELECT id FROM rutaec.cooperativas WHERE id=${coop}::uuid FOR UPDATE`;
      exigir(propietario.length, "Cooperativa no encontrada.", 404);
      const existente = x.id
        ? (
            await tx.$queryRaw<
              any[]
            >`SELECT * FROM rutaec.buses WHERE id=${x.id}::uuid AND cooperativa_id=${coop}::uuid FOR UPDATE`
          )[0]
        : null;
      exigir(!x.id || existente, "Bus no encontrado.", 404);

      if (existente) {
        const asignaciones = await tx.$queryRaw<{id:string}[]>`SELECT id FROM rutaec.personal_bus_asignaciones WHERE bus_id=${x.id}::uuid AND retirado_en IS NULL ORDER BY id`;
        const esperado = [...new Set<string>(x.asignacionesEsperadas)].sort();
        exigir(JSON.stringify(asignaciones.map(a=>a.id)) === JSON.stringify(esperado), 'El personal del bus cambió. Recarga para no sobrescribir sus asignaciones.', 409);
      }
      const actual = x.id
        ? (
            await tx.$queryRaw<
              any[]
            >`SELECT version FROM rutaec.planos_bus WHERE bus_id=${x.id}::uuid`
          )[0]
        : null;
      exigir(
        (actual?.version || 0) === x.version,
        "El bus cambió en otra ventana. Cierra y vuelve a editar para cargar la versión actual.",
        409,
      );
      const cats = await tx.$queryRaw<
        any[]
      >`SELECT codigo,activa FROM rutaec.categorias_asiento WHERE cooperativa_id=${coop}::uuid ORDER BY codigo FOR UPDATE`;
      exigir(
        plano.asientos.every((a) =>
          cats.some((c) => c.codigo === a.categoria && c.activa),
        ),
        "Todos los asientos deben tener una categoría activa de tu cooperativa.",
      );
      const comodidades = [...new Set<string>(d.comodidades)];
      exigir(
        (await tx.comodidades.count({
          where: { codigo: { in: comodidades } },
        })) === comodidades.length,
        "Hay comodidades que no existen.",
      );
      let grupo;
      if (d.grupoId) {
        exigir(UUID_FLOTA.test(d.grupoId), "Grupo inválido.");
        grupo = await tx.grupos_buses.findFirst({
          where: { id: d.grupoId, cooperativa_id: coop, activo: true },
        });
        exigir(grupo, "Selecciona un grupo activo de tu cooperativa.");
        exigir(
          grupo.tipo === d.alcance ||
            (grupo.tipo === "LOCAL" && d.alcance === "CANTONAL") ||
            (grupo.tipo === "LARGA_DISTANCIA" && d.alcance === "REGIONAL"),
          "El grupo no corresponde al ámbito seleccionado.",
        );
      } else {
        grupo = await tx.grupos_buses.findFirst({
          where: { cooperativa_id: coop, tipo: d.alcance, activo: true },
          orderBy: { nombre: "asc" },
        });
        if (!grupo)
          grupo = await tx.grupos_buses.create({
            data: {
              cooperativa_id: coop,
              tipo: d.alcance,
              nombre: `Servicio ${d.alcance.toLowerCase()}`,
            },
          });
      }
      let numero = existente?.numero_unidad;
      if (!existente) {
        exigir(
          typeof x.reservaId === "string" && UUID_FLOTA.test(x.reservaId),
          "Espera a que se asigne el número de unidad antes de crear el bus.",
        );
        const [reserva] = await tx.$queryRaw<
          any[]
        >`SELECT numero_unidad,bus_id FROM rutaec.reservas_numeracion_bus WHERE id=${x.reservaId}::uuid AND cooperativa_id=${coop}::uuid AND usuario_id=${sesion.id}::uuid FOR UPDATE`;
        exigir(
          reserva,
          "No se encontró la numeración de este formulario. Cierra y vuelve a registrar el bus.",
          409,
        );
        if (reserva.bus_id) {
          const previo = await tx.buses.findFirst({
            where: { id: reserva.bus_id, cooperativa_id: coop },
          });
          exigir(previo, "El número de unidad ya fue utilizado.", 409);
          const [versionPrevia] = await tx.$queryRaw<
            any[]
          >`SELECT version FROM rutaec.planos_bus WHERE bus_id=${previo.id}::uuid`;
          const vigentes = await tx.$queryRaw<{id:string}[]>`SELECT id FROM rutaec.personal_bus_asignaciones WHERE bus_id=${previo.id}::uuid AND retirado_en IS NULL ORDER BY id`;
          return { ...previo, version: versionPrevia?.version || 0, asignacionesVersion: vigentes.map(a=>a.id) };
        }
        numero = reserva.numero_unidad;
      }
      const valores = {
        grupo_id: grupo.id,
        placa: d.placa.trim().toUpperCase(),
        color: d.color.trim(),
        marca_chasis: d.marcaChasis.trim(),
        marca_carroceria: d.marcaCarroceria.trim(),
        anio: d.anio ?? null,
        pisos: d.pisos,
        capacidad: d.capacidad,
        imagen_url: d.imagenUrl || null,
      };
      await tx.$queryRaw`SELECT set_config('app.usuario_id',${sesion.id},true)`;
      const bus = existente
        ? await tx.buses.update({ where: { id: existente.id }, data: valores })
        : await tx.buses.create({
            data: { ...valores, cooperativa_id: coop, numero_unidad: numero },
          });
      if (!existente)
        await tx.$executeRaw`UPDATE rutaec.reservas_numeracion_bus SET bus_id=${bus.id}::uuid WHERE id=${x.reservaId}::uuid`;
      await tx.bus_comodidades.deleteMany({ where: { bus_id: bus.id } });
      if (comodidades.length)
        await tx.bus_comodidades.createMany({
          data: comodidades.map((comodidad) => ({ bus_id: bus.id, comodidad })),
        });
      await tx.asientos_bus.deleteMany({ where: { bus_id: bus.id } });
      await tx.asientos_bus.createMany({
        data: plano.asientos.map((a) => ({ ...a, bus_id: bus.id })),
      });
      const [guardado] = await tx.$queryRaw<
        any[]
      >`INSERT INTO rutaec.planos_bus(bus_id,cooperativa_id,configuraciones,actualizado_por) VALUES(${bus.id}::uuid,${coop}::uuid,${JSON.stringify(plano.configuraciones)}::jsonb,${sesion.id}::uuid) ON CONFLICT(bus_id) DO UPDATE SET configuraciones=excluded.configuraciones,actualizado_por=excluded.actualizado_por,actualizado_en=clock_timestamp(),version=rutaec.planos_bus.version+1 RETURNING version`;
      const anteriores = await tx.$queryRaw<
        any[]
      >`SELECT id,usuario_id FROM rutaec.personal_bus_asignaciones WHERE bus_id=${bus.id}::uuid AND retirado_en IS NULL`;
      const ids = [
        ...new Set<string>([
          ...solicitados,
          ...anteriores.map((a) => a.usuario_id),
        ]),
      ].sort();
      // Bloquear las personas en orden evita asignaciones simultáneas entre unidades.
      for (const id of ids) {
        const [miembro] = await tx.$queryRaw<
          any[]
        >`SELECT m.rol,m.activo,u.activo AS habilitado,u.correo_verificado_en FROM rutaec.miembros_cooperativa m JOIN rutaec.usuarios u ON u.id=m.usuario_id WHERE m.cooperativa_id=${coop}::uuid AND u.id=${id}::uuid FOR UPDATE OF m,u`;
        const previa = anteriores.find((a) => a.usuario_id === id);
        if (!solicitados.includes(id)) {
          if (previa)
            await tx.$executeRaw`UPDATE rutaec.personal_bus_asignaciones SET retirado_en=clock_timestamp(),retirado_por=${sesion.id}::uuid WHERE id=${previa.id}::uuid AND retirado_en IS NULL`;
          continue;
        }
        // Una asignación antigua inhabilitada puede conservarse para consulta; no se permite crear otra.
        if (previa) continue;
        exigir(
          bus.estado === "ACTIVO",
          "Activa el bus antes de asignar nuevo personal.",
          409,
        );
        exigir(
          miembro?.activo &&
            miembro.habilitado &&
            miembro.correo_verificado_en &&
            ["CHOFER", "AYUDANTE"].includes(miembro.rol),
          "El personal debe estar activo, verificado y pertenecer a esta cooperativa.",
        );
        const otros = await tx.$queryRaw<
          any[]
        >`SELECT bus_id FROM rutaec.personal_bus_asignaciones WHERE usuario_id=${id}::uuid AND retirado_en IS NULL`;
        exigir(
          !otros.length,
          "Una de las personas ya está asignada a otro bus. Actualiza el personal.",
          409,
        );
        await tx.$executeRaw`INSERT INTO rutaec.personal_bus_asignaciones(cooperativa_id,bus_id,usuario_id,puesto,asignado_por) VALUES(${coop}::uuid,${bus.id}::uuid,${id}::uuid,${miembro.rol},${sesion.id}::uuid)`;
      }
      const vigentes = await tx.$queryRaw<{id:string}[]>`SELECT id FROM rutaec.personal_bus_asignaciones WHERE bus_id=${bus.id}::uuid AND retirado_en IS NULL ORDER BY id`;
      return { ...bus, version: guardado.version, asignacionesVersion: vigentes.map(a=>a.id) };
    },
    { timeout: 20000 },
  );
}
