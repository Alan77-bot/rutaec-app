import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../../lib/prisma.js";
import { construirDestacadas, type FilaDestacada } from "./destacadas.js";

const router = Router();

// Lectura pública: no usa sesión y solo expone datos que ya son públicos de la cooperativa.
router.get(
  "/frecuencias-destacadas",
  rateLimit({ windowMs: 60_000, limit: 120, legacyHeaders: false, standardHeaders: true }),
  async (_req, res) => {
    try {
      const filas = await prisma.$queryRaw<FilaDestacada[]>`
        SELECT f.id::text AS frecuencia_id, f.codigo, c.id::text AS cooperativa_id,
               c.nombre_comercial AS cooperativa, c.logo_archivo_id::text AS logo_archivo_id,
               r.nombre AS ruta,
               (SELECT ci.nombre FROM rutaec.paradas_ruta pr JOIN rutaec.terminales t ON t.id = pr.terminal_id
                  JOIN rutaec.ciudades ci ON ci.id = t.ciudad_id WHERE pr.ruta_id = r.id ORDER BY pr.orden LIMIT 1) AS origen,
               (SELECT ci.nombre FROM rutaec.paradas_ruta pr JOIN rutaec.terminales t ON t.id = pr.terminal_id
                  JOIN rutaec.ciudades ci ON ci.id = t.ciudad_id WHERE pr.ruta_id = r.id ORDER BY pr.orden DESC LIMIT 1) AS destino,
               to_char(f.hora_salida, 'HH24:MI') AS hora_salida,
               COALESCE((SELECT array_agg(d.dia_iso::int ORDER BY d.dia_iso) FROM rutaec.dias_frecuencia d WHERE d.frecuencia_id = f.id), '{}') AS dias
          FROM rutaec.v_publicidad_frecuencias v
          JOIN rutaec.cooperativas c ON c.id = v.cooperativa_id AND c.activa
          JOIN rutaec.frecuencias f ON f.id = v.frecuencia_id AND f.cooperativa_id = v.cooperativa_id AND f.activa
          JOIN rutaec.rutas r ON r.id = f.ruta_id AND r.cooperativa_id = f.cooperativa_id AND r.activa`;

      res.setHeader("Cache-Control", "public, max-age=60");
      res.status(200).json({ datos: construirDestacadas(filas), generadoEn: new Date().toISOString() });
    } catch {
      console.error("[publicidad] No se pudieron consultar las frecuencias destacadas");
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ error: "No se pudo cargar la publicidad. La búsqueda de viajes sigue disponible." });
    }
  }
);

export default router;
