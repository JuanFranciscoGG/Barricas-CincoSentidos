# Checklist de producción y guía de operación

## Checklist
Estados: **Verificado** · **Parcial** · **Falla** · **Requiere configuración externa** · **No probado** · **No aplica**.

| Ítem | Estado | Evidencia / qué falta |
|---|---|---|
| Autenticación del personal | Verificado | bcrypt, límite por email, sesión atada a contraseña (AUTH-01), E2E |
| MFA de Dirección | Falla | No existe (AUTH-02) |
| PIN del cliente | Parcial | Seguro contra adivinanza; bloqueo abusable (PIN-01) |
| Aislamiento entre clientes | Verificado | Revisión de código + E2E |
| Acceso financiero privado | Verificado | Step-up de PIN; nada individual en barricas compartidas |
| Autorización en base de datos | Verificado | RLS 30/30 tablas en `public` (solo lectura) |
| Archivos privados | Verificado | Bucket privado, ruta controlada, validación de contenido (UPL-01) |
| Gestión de secretos | Parcial | Sin secretos en git; copias locales con credenciales (SEC-01); definir `PIN_ENCRYPTION_KEY` propia |
| HTTPS | Requiere configuración externa | HSTS se envía en producción; el hosting no está definido en el repo |
| Encabezados de seguridad | Parcial | Anti-iframe, nosniff, no-store, referrer; sin CSP completa de scripts |
| Vulnerabilidades de dependencias | Parcial | 0 críticas; 3 altas aceptadas (solo CLI de Prisma) |
| Integridad financiera | Verificado | 25 escenarios + FIN-01/FIN-02 corregidos |
| Prevención de duplicados | Verificado | Idempotencia y pruebas de concurrencia |
| Integridad de cotitularidad | Verificado | Pruebas existentes + E2E |
| Integridad de regalos | Parcial | Pruebas automatizadas; no recorrido en navegador |
| Excel consolidado | Verificado | Conciliado con panel y base (datos pequeños) |
| Backups de base | Requiere configuración externa | Depende del plan de Supabase |
| Prueba de restauración | No probado | Sin acceso |
| Monitoreo | Requiere configuración externa | Solo `AuditLog` y logs del servidor |
| Respuesta a incidentes | Verificado (documento) | Procedimiento abajo |
| Configuración de despliegue | Requiere configuración externa | No hay hosting/CI en el repo |
| Pruebas de regresión automatizadas | Verificado | `npm test` 251/251; `npm run check` |
| Usabilidad móvil | Parcial | Chromium a 375 px; sin dispositivos reales ni Safari |

## Antes de abrir a clientes reales (en orden)
1. Aprobar y aplicar en la base real el módulo de finanzas (con backup previo): a mano en Supabase con los archivos de `docs/auditoria-2026-12/supabase/` (instrucciones en `LEEME.txt`), o el programador con `npm run db:migrate` y `npm run db:finance`.
2. En el hosting: `SESSION_SECRET` y `PIN_ENCRYPTION_KEY` propios (32 bytes aleatorios cada uno, distintos entre sí y de los de desarrollo), `APP_URL` con `https://`, `FINANCE_SOURCE=database`.
3. Confirmar backups en Supabase (Project Settings → Database → Backups): frecuencia, retención y, si el plan lo permite, Point-in-Time Recovery. Hacer **una** restauración de prueba en un proyecto separado y comprobar que aparecen clientes, dueños, barricas, vinos, cargos, pagos, imputaciones, regalos y que las fotos (Storage) se ven.
4. Decidir AUTH-02 (PIN-01: Dirección decidió no tratarlo por ahora).
5. Borrar las copias locales con credenciales (SEC-01). Los esquemas sobrantes (OPS-02) ya se borraron el 08/12/2026.

## Objetivos de recuperación (propuestos, no medidos)
- RPO (cuánto dato se puede perder): 24 h con backups diarios; minutos con PITR.
- RTO (cuánto tarda volver): 4 h para restaurar la base y redeployar.
Estos valores son **objetivos propuestos**; no se midió ninguna restauración.

## Respuesta a incidentes (resumen para una bodega chica)
| Situación | Qué hacer |
|---|---|
| Sospecha de acceso no autorizado a una barrica | Panel → barrica → «Restablecer PIN» (corta todas las sesiones). Revisar `AuditLog` (`barrel.pin_failed`, `barrel.account_viewed`). |
| Cuenta del personal comprometida o persona que deja la bodega | `npm run db:users disable <usuario>`: desde esta auditoría corta sus sesiones al instante. Revisar `AuditLog` de esa persona. |
| Secreto expuesto (`.env`, clave de Supabase) | Rotar en Supabase (contraseña de la base / clave secreta) y en el hosting. Rotar `SESSION_SECRET` cierra todas las sesiones. Rotar `PIN_ENCRYPTION_KEY` deja los PINs no visibles (siguen funcionando; se ven de nuevo tras un reset). |
| Saldo financiero incorrecto | No editar la base a mano. Usar ajustes, desimputaciones o reversiones (quedan auditadas). Comparar con «Auditoría» de finanzas. |
| Datos dañados o borrados | Detener cambios, restaurar backup en un proyecto aparte, comparar y recuperar solo lo afectado. |
| Caída de la aplicación | Ver logs del hosting; comprobar estado de Supabase; redeployar el último build bueno. |

## Mantenimiento
- Antes de cada entrega: `npm run check` (tipos, lint, pruebas, dependencias críticas y build). Necesita `DIRECT_URL` de un proyecto de desarrollo (las pruebas crean y borran sus propios esquemas).
- Recorridos manuales con datos ficticios: `npx tsx scripts/audit/e2e-setup.ts`, luego la configuración `barricas-audit-e2e` (puerto 3500) y al final `--drop`.
- Revisar `npm audit` una vez por mes; actualizar Prisma cuando corrija `effect`.
- Revisar `AuditLog` de fallos de PIN y login una vez por semana.
