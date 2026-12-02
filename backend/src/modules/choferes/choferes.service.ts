import bcrypt from "bcryptjs";
import { prisma } from "../../lib/prisma.js";
import { ErrorAutenticacion } from "../usuarios/usuarios.service.js";
import { esCorreoValido } from "../usuarios/correo.validacion.js";

// El gerente administra a los choferes de su cooperativa con las mismas reglas que
// a sus oficinistas: cuenta propia, correo por verificar y una sola cooperativa activa.

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CAMPOS_REGISTRO = [
  "nombres",
  "apellidos",
  "correo",
  "numero_documento",
  "telefono",
  "clave",
];

function objeto(entrada: unknown): Record<string, unknown> {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErrorAutenticacion(400, "Los datos enviados no son válidos.");
  }
  return entrada as Record<string, unknown>;
}

export async function listarChoferes(cooperativaId: string) {
  const miembros = await prisma.miembros_cooperativa.findMany({
    where: { cooperativa_id: cooperativaId, rol: "CHOFER" },
    select: {
      activo: true,
      asignado_en: true,
      usuarios: {
        select: {
          id: true,
          nombres: true,
          apellidos: true,
          correo: true,
          telefono: true,
          numero_documento: true,
          correo_verificado_en: true,
        },
      },
    },
    orderBy: { asignado_en: "desc" },
  });

  return miembros.map(({ usuarios: u, activo, asignado_en }) => ({
    id: u.id,
    nombres: u.nombres,
    apellidos: u.apellidos,
    correo: u.correo,
    telefono: u.telefono,
    numero_documento: u.numero_documento,
    correo_verificado: Boolean(u.correo_verificado_en),
    activo,
    asignado_en,
  }));
}

export async function registrarChofer(cooperativaId: string, entrada: unknown) {
  const datos = objeto(entrada);

  if (
    Object.keys(datos).length !== CAMPOS_REGISTRO.length ||
    Object.keys(datos).some((campo) => !CAMPOS_REGISTRO.includes(campo))
  ) {
    throw new ErrorAutenticacion(400, "Los campos del registro no son válidos.");
  }

  const texto = (campo: string, maximo: number) => {
    const valor = datos[campo];
    if (typeof valor !== "string" || !valor.trim() || valor.trim().length > maximo) {
      throw new ErrorAutenticacion(
        400,
        `El campo ${campo} es obligatorio y admite hasta ${maximo} caracteres.`
      );
    }
    return valor.trim();
  };

  const nombres = texto("nombres", 100);
  const apellidos = texto("apellidos", 100);
  const correo = texto("correo", 254).toLowerCase();
  const numeroDocumento = texto("numero_documento", 10);
  const telefono = texto("telefono", 10);
  const clave = datos.clave;

  if (!esCorreoValido(correo)) {
    throw new ErrorAutenticacion(400, "El correo no es válido.");
  }
  if (!/^\d{10}$/.test(numeroDocumento)) {
    throw new ErrorAutenticacion(400, "La cédula debe contener exactamente 10 dígitos.");
  }
  if (!/^09\d{8}$/.test(telefono)) {
    throw new ErrorAutenticacion(400, "El celular debe comenzar con 09 y tener 10 dígitos.");
  }
  if (typeof clave !== "string" || clave.length < 12 || Buffer.byteLength(clave, "utf8") > 72) {
    throw new ErrorAutenticacion(
      400,
      "La contraseña debe tener al menos 12 caracteres y hasta 72 bytes."
    );
  }

  const cooperativa = await prisma.cooperativas.findUnique({
    where: { id: cooperativaId },
    select: { activa: true },
  });
  if (!cooperativa?.activa) {
    throw new ErrorAutenticacion(409, "La cooperativa no está disponible.");
  }

  const existente = await prisma.usuarios.findFirst({
    where: {
      OR: [
        { correo: { equals: correo, mode: "insensitive" } },
        { pais_documento: "EC", tipo_documento: "CEDULA", numero_documento: numeroDocumento },
      ],
    },
    select: { id: true },
  });
  if (existente) {
    throw new ErrorAutenticacion(409, "Ya existe una cuenta con ese correo o documento.");
  }

  const passwordHash = await bcrypt.hash(clave, 12);

  try {
    const usuario = await prisma.usuarios.create({
      data: {
        nombres,
        apellidos,
        correo,
        tipo_documento: "CEDULA",
        pais_documento: "EC",
        numero_documento: numeroDocumento,
        telefono,
        password_hash: passwordHash,
        activo: true,
        correo_verificado_en: null,
        miembros_cooperativa: {
          create: { cooperativa_id: cooperativaId, rol: "CHOFER", activo: true },
        },
      },
      select: { id: true, nombres: true, apellidos: true, correo: true },
    });

    return { ...usuario, cooperativa_id: cooperativaId, correo_verificado: false };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      throw new ErrorAutenticacion(409, "Ya existe una cuenta con ese correo o documento.");
    }
    throw error;
  }
}

export async function cambiarEstadoChofer(
  cooperativaId: string,
  usuarioId: string,
  entrada: unknown
) {
  if (!UUID.test(usuarioId)) {
    throw new ErrorAutenticacion(400, "El chofer no es válido.");
  }

  const datos = objeto(entrada);
  if (Object.keys(datos).length !== 1 || typeof datos.activo !== "boolean") {
    throw new ErrorAutenticacion(400, "Debes enviar activo como booleano.");
  }
  const activar = datos.activo;

  return prisma.$transaction(async (tx) => {
    const asignacion = await tx.miembros_cooperativa.findUnique({
      where: {
        cooperativa_id_usuario_id: { cooperativa_id: cooperativaId, usuario_id: usuarioId },
      },
    });

    // Un chofer de otra cooperativa responde igual que uno inexistente.
    if (!asignacion || asignacion.rol !== "CHOFER") {
      throw new ErrorAutenticacion(404, "El chofer no pertenece a esta cooperativa.");
    }

    if (activar) {
      const otras = await tx.miembros_cooperativa.count({
        where: { usuario_id: usuarioId, activo: true, cooperativa_id: { not: cooperativaId } },
      });
      if (otras > 0) {
        throw new ErrorAutenticacion(409, "El usuario ya trabaja activo en otra cooperativa.");
      }
    }

    const resultado = await tx.miembros_cooperativa.update({
      where: {
        cooperativa_id_usuario_id: { cooperativa_id: cooperativaId, usuario_id: usuarioId },
      },
      data: { activo: activar },
      select: { usuario_id: true, activo: true },
    });

    // Al desactivarlo se cierran sus sesiones abiertas.
    if (!activar) {
      await tx.tokens_acceso.updateMany({
        where: { usuario_id: usuarioId, proposito: "REFRESH", revocado_en: null },
        data: { revocado_en: new Date() },
      });
    }

    return resultado;
  });
}
