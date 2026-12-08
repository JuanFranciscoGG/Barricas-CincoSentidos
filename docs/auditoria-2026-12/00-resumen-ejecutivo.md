# Auditoría integral — resumen ejecutivo (7 de diciembre de 2026)

Aplicación: Barricas · Bodega Cinco Sentidos (rama `feature/mi-cuenta`).
Commit base: `e43f2fa` («Seguridad: auditoría y endurecimiento sin cambios de funcionalidad»), **más los cambios sin commitear** de la rama (biblioteca de barricas y módulo de finanzas). Ningún cambio de esta auditoría fue commiteado, desplegado ni aplicado a la base real.

## Qué se hizo

- Inventario del repositorio, del esquema (46 modelos Prisma, 7 migraciones) y de todas las acciones de servidor y rutas.
- Revisión de código orientada a amenazas: acceso del personal, PIN de barrica, enlaces NFC/QR, aislamiento entre clientes y cotitulares, finanzas, archivos, exportación Excel, dependencias y secretos.
- Pruebas reales: suite automatizada completa, pruebas nuevas de concurrencia financiera, y recorridos en navegador (Chromium del panel integrado) contra un **esquema aislado `audit_e2e` con datos ficticios** y el build de producción (`next start`). El esquema se eliminó al terminar.
- Correcciones con prueba de regresión para cada defecto confirmado.

## Resultado

| | Antes | Después |
|---|---|---|
| Pruebas automatizadas | 232 / 232 pasan | **251 / 251 pasan** (19 nuevas), 0 fallidas, 0 omitidas |
| Typecheck (`tsc`) | OK | OK |
| Lint | 0 errores, 1 aviso | 0 errores, 1 aviso (preexistente, `prisma/seed.ts`) |
| Build de producción | — | OK |
| `npm audit` | 1 crítica, 3 altas, 1 baja | 0 críticas, 3 altas (misma cadena, solo herramienta Prisma CLI), 0 bajas |

**Defectos confirmados: 8 corregidos** (3 altos, 2 medios, 3 bajos) y **9 riesgos/observaciones abiertos** que requieren una decisión de negocio, configuración externa o una migración (detalle en [01-registro-de-defectos.md](01-registro-de-defectos.md)). No se encontró ninguna vulnerabilidad crítica explotable en la aplicación.

Lo más importante que se corrigió:

1. **AUTH-01 (alta)** — Una sesión del personal seguía funcionando hasta 14 días después de deshabilitar el usuario o cambiarle la contraseña. Ahora la sesión queda atada a la contraseña y dura 12 horas. Verificado en navegador: al cambiar la contraseña, la sesión abierta pierde acceso al instante.
2. **DATA-01 (alta)** — Cualquier rol del personal (también Enología y Comercial) podía borrar definitivamente un cliente con todas sus barricas, operaciones, fotos y embotellados, sin registro de auditoría. Ahora solo Dirección puede borrar, y solo clientes sin vinos; el borrado queda auditado.
3. **FIN-01 (alta)** — Un saldo a favor ya devuelto al cliente podía volver a imputarse a una deuda, dejando saldo a favor negativo. Reproducido (−USD 100) y corregido.
4. **FIN-02 (media)** — Anular un cargo mientras se registraba un pago sobre él podía dejar dinero imputado a un cargo anulado. Reproducido y corregido.

## Lo que se verificó y está bien

- La página NFC/QR bloqueada no envía ningún dato de la barrica (solo la pantalla de PIN); sin caché, `noindex`, anti-iframe.
- PIN verificado en el servidor, con hash bcrypt, bloqueos escalonados y sesión por barrica re-validada en cada acción.
- Aislamiento de cotitulares: con el PIN compartido no se ven los cargos ni pagos individuales de cada dueño (verificado en navegador).
- Las cifras de un mismo cliente coinciden en: panel del cliente, cuentas de Dirección, resumen de finanzas y Excel consolidado (verificado con valores calculados a mano).
- Base real (`public`): las 30 tablas tienen RLS activo y ningún permiso para los roles de la API pública de Supabase (consulta de solo lectura).
- Sin secretos en ningún commit del historial.

## Decisión de preparación para producción

**Condicionalmente lista**, dentro del alcance verificado. Antes de operar con clientes reales hacen falta:

1. Aplicar la migración de finanzas y su catálogo en la base real (pendiente de aprobación, ya documentado).
2. Confirmar el plan de backups de Supabase y hacer **una prueba de restauración** (no se pudo verificar: requiere acceso a la consola).
3. Definir y configurar el hosting de producción con HTTPS (no hay configuración de despliegue en el repositorio).
4. Decidir sobre los riesgos abiertos PIN-01 (bloqueo abusable) y AUTH-02 (sin segundo factor para Dirección).

No se afirma que la aplicación esté libre de vulnerabilidades. Lo que no se probó está listado en [04-pruebas-y-resultados.md](04-pruebas-y-resultados.md).

## Documentos

- [01-registro-de-defectos.md](01-registro-de-defectos.md) — registro completo, con severidad, evidencia, corrección y prueba.
- [02-seguridad-y-modelo-de-amenazas.md](02-seguridad-y-modelo-de-amenazas.md) — activos, límites de confianza, amenazas y controles.
- [03-finanzas-y-base-de-datos.md](03-finanzas-y-base-de-datos.md) — auditoría financiera, escenarios e integridad de datos.
- [04-pruebas-y-resultados.md](04-pruebas-y-resultados.md) — qué se ejecutó, resultados, rendimiento y qué no se probó.
- [05-checklist-produccion-y-operacion.md](05-checklist-produccion-y-operacion.md) — checklist, backups, incidentes y mantenimiento.
