export async function ampliacionApi(ruta, method = "GET", datos, signal) {
  const r = await fetch("/api" + ruta, {
    method,
    credentials: "include",
    signal,
    headers: datos ? { "Content-Type": "application/json" } : {},
    ...(datos ? { body: JSON.stringify(datos) } : {}),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || "No se pudo completar la operación.");
  return b.datos;
}
