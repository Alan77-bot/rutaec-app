// El chofer es un rol nuevo: en lugar de revisar cada ruta existente, se le permite
// solo lo que necesita (su cuenta, sus avisos y el módulo /api/chofer, donde irán sus
// viajes y el abordaje) y todo lo demás responde 403. Así una ruta futura no queda
// abierta para él por descuido.
const PREFIJOS_DEL_CHOFER = ["/api/usuarios", "/api/notificaciones", "/api/chofer"];
const RUTAS_ABORDAJE = new Set([
  "/api/boletos/abordaje/viajes",
  "/api/boletos/verificar",
  "/api/boletos/abordar",
]);

export function fueraDelAlcanceDelChofer(rol: string, url: string): boolean {
  if (rol !== "chofer") return false;

  const ruta = url.split("?")[0].toLowerCase();
  if (RUTAS_ABORDAJE.has(ruta)) return false;
  return !PREFIJOS_DEL_CHOFER.some(
    (prefijo) => ruta === prefijo || ruta.startsWith(`${prefijo}/`)
  );
}

export const MENSAJE_FUERA_DE_ALCANCE =
  "Tu cuenta de chofer no tiene acceso a esta operación.";
