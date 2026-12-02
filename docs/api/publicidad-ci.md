# CDCA-31 — Validación CI

La rama incorpora develop (CDCA-56) sin modificar los 11 archivos originales de Dario. El job obligatorio Backend e integración conserva la suite general y añade una base efímera independiente `rutaec_cdca31_pruebas` en PostgreSQL 17. Aplica esquema, catálogo, configuración y ventanilla, y ejecuta dos veces la migración de publicidad con ON_ERROR_STOP. Ejecuta explícitamente la suite con RUTAEC_TEST_PUBLICIDAD=1. No usa datos reales. La ejecución y aprobación de la versión final quedan pendientes hasta verificar GitHub Actions. QA visual posterior al merge.
