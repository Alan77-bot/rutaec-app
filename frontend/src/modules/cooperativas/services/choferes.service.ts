const BASE_URL = "/api/choferes";

export interface Chofer {
  id: string;
  nombres: string;
  apellidos: string;
  correo: string;
  telefono: string;
  numero_documento: string;
  correo_verificado: boolean;
  activo: boolean;
  asignado_en: string;
}

export interface DatosNuevoChofer {
  nombres: string;
  apellidos: string;
  correo: string;
  numero_documento: string;
  telefono: string;
  clave: string;
}

async function solicitar<T>(ruta: string, metodo = "GET", cuerpo?: unknown): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE_URL}${ruta}`, {
      method: metodo,
      credentials: "include",
      headers: cuerpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new Error("No se pudo conectar con el servidor.");
  }

  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new Error(datos?.error ?? "No se pudo completar la operación.");
  return datos.datos as T;
}

export const choferesService = {
  listar: () => solicitar<Chofer[]>("/"),
  registrar: (datos: DatosNuevoChofer) => solicitar<Chofer>("/", "POST", datos),
  cambiarEstado: (id: string, activo: boolean) =>
    solicitar<{ usuario_id: string; activo: boolean }>(`/${encodeURIComponent(id)}/estado`, "PATCH", { activo }),
};
