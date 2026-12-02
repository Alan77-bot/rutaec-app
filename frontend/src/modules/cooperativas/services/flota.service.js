export async function flota(ruta, method = "GET", datos, signal) {
  const respuesta = await fetch("/api/flota" + ruta, {
    method,
    credentials: "include",
    signal,
    headers: datos ? { "Content-Type": "application/json" } : {},
    ...(datos ? { body: JSON.stringify(datos) } : {}),
  });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok)
    throw new Error(
      cuerpo.error || "No se pudo completar la operación de flota.",
    );
  return cuerpo.datos;
}
