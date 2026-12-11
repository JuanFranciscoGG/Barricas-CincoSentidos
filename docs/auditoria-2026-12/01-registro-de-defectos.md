# Registro de defectos y riesgos

Severidad: **Crítica** (acceso administrativo no autorizado, exposición masiva, corrupción financiera grave) · **Alta** · **Media** · **Baja** · **Informativa**. «Confirmado» = reproducido o demostrado en el código; «Riesgo» = posible, no explotado.

## Corregidos

### AUTH-01 · Alta · Confirmado · Corregido
**Sesión del personal sobrevive a la baja o al cambio de contraseña.**
- Antes: la cookie solo guardaba el id del usuario. `npm run db:users disable` y el cambio de contraseña solo reemplazan el hash, así que una sesión ya abierta (por ejemplo, en el teléfono de un empleado que se fue) seguía con acceso hasta que venciera la cookie: 14 días (valor por defecto de iron-session).
- Causa: la sesión no estaba ligada a ninguna credencial revocable.
- Corrección: la sesión guarda una huella HMAC del hash de contraseña (`src/lib/staff-session-check.ts`) que se compara en cada pedido (`src/lib/auth-guard.ts`, también la ruta de exportación). Duración máxima 12 h. Cookie `httpOnly` explícita. Las sesiones abiertas antes del cambio piden ingresar de nuevo una vez.
- Prueba: `src/lib/audit-2026-12.test.ts` (6 casos). E2E: con la sesión de Dirección abierta se rotó la contraseña en el esquema aislado → el panel redirigió al login y la exportación devolvió 403.

### DATA-01 · Alta · Confirmado · Corregido
**Cualquier rol del personal podía borrar un cliente con todo su historial.**
- Antes: `deleteCustomer` solo exigía sesión de personal (cualquier rol). Borraba, sin auditoría, los vinos del cliente con sus barricas físicas, operaciones, fotos, controles, embotellados, mensajes e historia. Si la barrica tenía dueños, regalos, enlaces de PIN o cargos, la transacción fallaba con un error de base de datos no controlado.
- Corrección: solo Dirección; solo clientes **sin vinos registrados** (cargados por error); queda en el registro de auditoría. La pantalla ya no ofrece el botón cuando hay historial y explica por qué (`src/lib/customer-delete.ts`, `src/lib/actions/customers.ts`, `customers/[id]/edit/page.tsx`).
- Prueba: `src/lib/customer-delete.test.ts` (3 casos). E2E: la pantalla de un cliente con vino muestra el aviso y no el botón.
- Nota: si alguna vez hace falta eliminar un cliente con historial, es una decisión de negocio que conviene resolver con un «archivado», no con borrado.

### FIN-01 · Alta · Confirmado · Corregido
**El saldo a favor ya devuelto podía imputarse otra vez.**
- Antes: al imputar un pago se controlaba solo lo no imputado de ESE pago. Las devoluciones salen del saldo a favor general del cliente, no de un pago concreto. Secuencia: pago de 100 sin imputar → devolución de 100 → imputar los mismos 100 a una deuda = saldo a favor −100 (dinero que ya se devolvió cuenta como cobrado). También ocurría en paralelo.
- Corrección: lo disponible para imputar es el mínimo entre lo no imputado del pago y el saldo a favor total del cliente en esa moneda; además, imputaciones y devoluciones usan el mismo bloqueo transaccional (`src/lib/finance/service.ts`, `applyAllocationsTx`).
- Prueba: `src/lib/finance/concurrency.test.ts` (caso secuencial y caso concurrente). Antes de corregir: falló en la primera ronda con −10000 (USD −100).
- Impacto real: el módulo de finanzas todavía no está aplicado en la base real, así que no hay datos afectados.

### FIN-02 · Media · Confirmado · Corregido
**Anulación de cargo en paralelo con un pago.**
- Antes: la anulación bloqueaba la fila del cargo; el registro de pago bloquea las filas de las obligaciones. Ejecutados a la vez, el cargo quedaba anulado con un pago imputado.
- Corrección: la anulación también bloquea las obligaciones antes de verificar imputaciones.
- Prueba: `concurrency.test.ts` (6 rondas). Antes: falló en la ronda 0.

### UPL-01 · Baja · Confirmado · Corregido
**Fotos del personal sin validación de contenido.** Se guardaba cualquier archivo con cualquier extensión (solo limitado a 9 MB por la configuración general). No era explotable para XSS porque la ruta `/uploads` solo sirve tipos de imagen con `nosniff`, pero permitía guardar contenido arbitrario en el almacenamiento.
Corrección: tipo detectado por los bytes (JPG/PNG/WEBP/GIF), máximo 8 MB (`src/lib/upload.ts`, `src/lib/image-type.ts`). Prueba: `audit-2026-12.test.ts`.

### DEP-01 · Baja (reportada como crítica por npm) · Corregido
`cross-spawn` (crítica) y `minimatch` (baja) en herramientas de desarrollo (ESLint, Prisma CLI). No se ejecutan en producción ni procesan datos de terceros. Actualizadas con `npm audit fix` (sin cambios mayores, solo `package-lock.json`).

### TEST-01 · Media (calidad) · Confirmado · Corregido
**Suite de pruebas inestable.** Cada archivo de prueba con base de datos corre en paralelo y abre 2–3 conexiones; el pooler de Supabase admite 15. Con 3 archivos más, la suite fallaba por `EMAXCONNSESSION`. Además, si un archivo fallaba mientras armaba su esquema temporal, ese esquema quedaba sin borrar.
Corrección: `--test-concurrency=4` en `npm test`; `src/lib/test-db.ts` borra el esquema si falla su creación.

### UX-01 · Baja · Confirmado · Corregido
En una barrica compartida, el panel financiero decía «Todavía no hay conceptos registrados en tu cuenta» aunque existieran conceptos individuales ocultos por privacidad. Ahora explica que son individuales y se consultan con la bodega. Verificado en navegador.

## Abiertos (requieren decisión, configuración externa o migración)

### PIN-01 · Media · Riesgo
**El bloqueo por intentos fallidos puede usarse para negar el acceso al dueño legítimo.** El contador es por barrica y no decae con el tiempo: después de 11 fallos, cada intento erróneo bloquea 60 minutos. Quien tenga la URL (está en el NFC/QR) puede mantener la barrica bloqueada. La protección contra adivinanza es buena (con ~24 intentos por día, adivinar 1 de 1.000.000 lleva décadas), pero tiene este costo.
Recomendación: reiniciar el contador tras 24 h sin fallos (requiere una columna nueva → migración) y que Dirección pueda desbloquear desde el panel. Se puede hacer cuando se apruebe una migración.

### AUTH-02 · Media · Riesgo
**Dirección no tiene segundo factor (MFA).** Dirección puede ver PINs, exportar todas las finanzas y administrar dueños. Recomendación: TOTP (app de autenticación) para `owner_admin`. Requiere migración y que cada administrador se enrole; no se implementó para no cambiar el acceso sin su participación.

### AUTH-03 · Baja · Riesgo
El límite de intentos de login es por email (10 en 15 min). No hay un límite global ni por IP, así que probar muchas cuentas distintas no se frena. Con pocas cuentas de personal el riesgo es bajo. Recomendación: límite global de fallos por minuto o protección en el proveedor de hosting.

### PIN-02 · Informativa · Decisión existente
El PIN se guarda además cifrado (AES-256-GCM) para que Dirección pueda verlo; cada consulta queda auditada. Es una decisión de negocio ya tomada. Si no se define `PIN_ENCRYPTION_KEY`, la clave se deriva de `SESSION_SECRET`: recomendamos una clave propia en producción, para que la filtración de un secreto no exponga el otro.

### FIN-03 · Baja · Decisión
Los avisos de pago pendientes («Informar un pago») se muestran a cualquiera con el PIN de la barrica: fecha e importe, sin nombre. En barricas compartidas, un cotitular ve que alguien informó un pago. Está documentado en el código como intencional; conviene confirmarlo junto con la visibilidad de barricas compartidas (pendiente en `docs/finanzas.md`).

### DEP-02 · Baja · Aceptado
`effect` (ReDoS) dentro de la herramienta Prisma CLI. Solo «se arregla» bajando a Prisma 6 (incompatible). No procesa datos de usuarios. Revisar cuando Prisma publique una versión corregida.

### SEC-01 · Informativa
En la carpeta local (no en git) hay copias de `.env` antiguas con la cadena de conexión de la base en texto plano (`.env.before-supabase.bak`) y copias `dev.db*` con hashes de contraseñas. Recomendación: borrarlas; si la PC es compartida o se respalda en la nube, rotar la contraseña de la base.

### OPS-01 · Media · Requiere configuración externa
No hay configuración de hosting, CI ni backups en el repositorio. No se pudo verificar HTTPS de producción, política de backups de Supabase ni hacer una prueba de restauración. Ver [05-checklist-produccion-y-operacion.md](05-checklist-produccion-y-operacion.md).

### FIN-03 · Media · Transacciones cortadas por tiempo — **Corregido (08/12/2026)**
Al emitir una solicitud de pago, Dirección vio «No se pudo completar la operación» (en el servidor: error de clave foránea `FinPaymentRequestItem_requestId_fkey`). No se guardó nada a medias.
- **Causa:** Prisma corta cada transacción a los 5 s. Una operación de ~10 consultas a la base de São Paulo, con la conexión recién abierta, puede pasar ese límite; Prisma deshace a mitad de camino y las consultas que siguen fallan con errores engañosos.
- **Corrección:** límite por defecto de 20 s (10 s para conseguir conexión) en `src/lib/prisma.ts`.
- **Prueba:** `concurrency.test.ts`, «transaction time limit»: una transacción de 6 s confirma. Falla sin la corrección y pasa con ella.
- **Verificación:** recorrido en navegador sobre `audit_e2e` con el servidor recién iniciado; la solicitud se emitió sin errores.

### OPS-02 · Baja · Limpieza — **Corregido (08/12/2026)**
En el proyecto de Supabase quedaban 23 esquemas `test_*` y `preview_fin` de corridas de prueba anteriores. Con autorización de Dirección se revisó cada uno (solo lectura: dueño, nombre, dependencias externas —solo su almacenamiento `pg_toast`—, claves foráneas entre esquemas —ninguna—, funciones externas que dependan —ninguna—, contenido —solo datos ficticios con emails `t.local`, `example.com`, `example.test`—) y se borraron **uno por uno por nombre exacto** (`scripts/audit/drop-temp-schemas.ts`, que repite los controles antes de cada borrado). Después se verificó `public`: 30 tablas, RLS en todas, sin permisos para `anon`/`authenticated`, 6 migraciones aplicadas, datos sin cambios.

Causa: corridas cortadas (Ctrl+C, cierre forzado) o fallas al crear el esquema. Corrección: las pruebas nombran los esquemas `test_<segundos>_<hex>`, los borran al terminar (pasen o fallen), al recibir Ctrl+C, y cada corrida nueva borra los sobrantes de más de 2 h. Manual: `npm run test:cleanup`. Pruebas: `src/lib/test-db.test.ts`.

## Revisados sin hallazgos
Inyección SQL (todo SQL crudo usa parámetros de Prisma), XSS (React escapa; no hay `dangerouslySetInnerHTML` con datos de usuarios), redirecciones abiertas (`safeNext` en login), recorrido de rutas en `/uploads` (patrón estricto; probado), autorización por rol en todas las páginas del panel (94 controles; ninguna página sin control), autorización de finanzas por permiso en cada acción, inyección de fórmulas en Excel (las celdas de texto son cadenas en línea, nunca fórmulas; 0 fórmulas en el archivo generado), regalos (inserción atómica con bloqueo e idempotencia, ya cubierta por pruebas), tokens de activación de PIN (256 bits, un solo uso, solo se guarda el hash, en el fragmento de la URL).
