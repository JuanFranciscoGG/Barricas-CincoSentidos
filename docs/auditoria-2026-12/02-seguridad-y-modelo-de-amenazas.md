# Seguridad y modelo de amenazas

Referencias usadas: STRIDE; OWASP Top 10 (2021); OWASP API Security Top 10 (2023); OWASP ASVS 4.0.3 como guía de controles. Las versiones son las publicadas y vigentes al momento de la auditoría según el conocimiento del equipo; no se re-verificaron en línea.

## Arquitectura en una frase
Next.js 16 (App Router, Server Actions) + Prisma 7 sobre PostgreSQL de Supabase (conexión directa como dueño de las tablas, nunca por la API pública de Supabase) + Supabase Storage privado para fotos. Dos accesos totalmente separados: **personal** (usuario y contraseña, cookie `barricas_session`) y **barrica** (URL NFC/QR + PIN de 6 dígitos, cookie `barricas_owner`, una entrada por barrica). Los clientes no tienen cuentas.

## Activos
| Activo | Dónde | Sensibilidad |
|---|---|---|
| Datos de contacto de dueños y clientes | `Owner`, `Customer` | Personal |
| Finanzas: cargos, pagos, comprobantes, saldos | `Fin*`, archivos `proof-*` | Financiera (alta) |
| PIN de barrica | `Barrel.pinHash` (bcrypt) + `pinEncrypted` (AES-GCM) | Credencial |
| Contraseñas del personal | `User.passwordHash` (bcrypt) | Credencial |
| Sesiones | cookies cifradas con `SESSION_SECRET` | Credencial |
| Fotos privadas de producción | Storage privado `uploads` | Privada |
| Historial de producción, regalos, historia del cliente | `WineProject`, `Operation`, `Gift`, `CustomerStory` | Privada, de valor comercial |
| Secretos de infraestructura | `.env` (local / hosting) | Crítica |

## Límites de confianza
1. **Visitante anónimo → página NFC/QR.** Tener la URL no prueba nada (el NFC/QR se puede copiar o fotografiar). Solo ve la pantalla de PIN y la foto de portada.
2. **Quien conoce el PIN → barrica.** El PIN prueba acceso a ESA barrica, no identidad: es compartido entre cotitulares.
3. **Panel financiero del cliente.** Pide el PIN otra vez (step-up) y nunca muestra conceptos individuales si la barrica tiene más de un dueño activo.
4. **Personal → panel interno.** Tres roles: Dirección (`owner_admin`), Enología, Comercial. Finanzas por permisos (`src/lib/finance/permissions.ts`).
5. **Servidor → base de datos.** Rol dueño; RLS activo sin políticas para que la API pública de Supabase no pueda leer nada.
6. **Servidor → Storage.** Clave secreta solo en el servidor; el bucket es privado y todo pasa por `/uploads/[name]` con control de acceso.

## Amenazas principales (STRIDE) y estado

| # | Amenaza | Escenario | Controles existentes | Faltante / acción | Verificación |
|---|---|---|---|---|---|
| T1 | Suplantación — URL NFC copiada | Alguien fotografía el QR y abre la barrica | PIN obligatorio; página bloqueada sin datos; sesión por barrica | — | E2E: HTML bloqueado sin datos; `noindex`, `no-store` |
| T2 | Fuerza bruta del PIN | Script que prueba PINs | bcrypt; 5 intentos libres y bloqueo escalonado hasta 1 h; contador atómico | **PIN-01**: el bloqueo se puede abusar para negar acceso | Pruebas existentes `owners/service.test.ts`; E2E de PIN incorrecto |
| T3 | Sesión robada del personal | Teléfono perdido / ex empleado | Cookie cifrada `httpOnly`, re-lectura del usuario en cada pedido | **AUTH-01 corregido**: atada a la contraseña, 12 h | Prueba unitaria + E2E |
| T4 | Elevación vertical | Enología/Comercial usan funciones de Dirección | `requireAdminSession`, permisos de finanzas por acción | **DATA-01 corregido** (borrado de clientes) | Revisión de las 18 familias de acciones; prueba de DATA-01 |
| T5 | IDOR horizontal | Cliente A cambia el token/ids para ver a B | Barrica resuelta en el servidor desde el token; la sesión es por id de barrica y se re-valida; acciones nunca confían en ids del cliente | — | Revisión de código + pruebas existentes de sesión por barrica |
| T6 | Fuga entre cotitulares | Cotitular ve deuda/pagos del otro | `isVisible` en `compute.ts`: lo individual solo con un único dueño activo | FIN-03 (avisos pendientes, decisión) | E2E: barrica compartida no muestra USD 700 / 450 individuales |
| T7 | Divulgación por archivos | Adivinar nombres de fotos/comprobantes | Nombres UUID, patrón estricto, 404 idéntico para «no existe» y «no autorizado», comprobantes solo personal | **UPL-01 corregido** (validación de contenido) | E2E: `/uploads/proof-…` → 404; recorrido de rutas → 404 |
| T8 | Manipulación financiera | Doble envío, carreras, devoluciones | Idempotencia, transacciones, bloqueos | **FIN-01 / FIN-02 corregidos** | `concurrency.test.ts` |
| T9 | Repudio | Cambios sin rastro | `AuditLog` en finanzas, PIN, dueños, logins | Borrado de clientes ahora auditado | Prueba DATA-01 |
| T10 | Exposición de la base por la API de Supabase | Uso de la clave publicable | RLS sin políticas, permisos revocados | — | Consulta de solo lectura en `public`: 30/30 tablas OK |
| T11 | Secretos filtrados | `.env` en git | `.gitignore` | SEC-01 (copias locales) | Escaneo del historial completo: sin secretos |
| T12 | Clickjacking / caché | Enmarcar el PIN; caché compartida | `frame-ancestors 'none'`, `X-Frame-Options`, `no-store` en `/wine`, `/dashboard`, `/login` | CSP completa de scripts no implementada (requiere nonces) | Encabezados verificados con `curl` |
| T13 | Denegación de servicio | Bloquear barrica; cargas grandes | Límite de 9 MB en acciones, 5 MB comprobantes | PIN-01; límite global de login (AUTH-03) | — |

## Autenticación del personal (detalle)
- Contraseñas bcrypt (10 rondas), comparación con hash ficticio para no revelar si el email existe, mensaje de error genérico.
- Límite: 10 fallos por email en 15 min, contado en la base (vale con varios servidores).
- Cierre de sesión destruye la cookie. Con AUTH-01, cambiar la contraseña invalida todas las sesiones de ese usuario.
- Sin recuperación de contraseña por email (se gestiona por terminal con `npm run db:users`): no hay superficie de «olvidé mi contraseña».
- **Sin MFA (AUTH-02).**

## PIN de 6 dígitos (detalle)
- Generación: lo elige el cliente al activar con un enlace de un solo uso (256 bits, 72 h, solo se guarda el hash).
- Verificación siempre en el servidor; el PIN no aparece en respuestas, registros ni en el HTML.
- Sesión: cookie de navegador (se pierde al cerrar), 30 min de inactividad, 12 h máximo, y recargar la página pide el PIN de nuevo.
- Reset: invalida el PIN anterior y todas las sesiones de inmediato.
- ¿Alcanza para información financiera? Con el step-up y la regla de «nada individual en barricas compartidas», sí para el alcance actual. Si en el futuro se quisiera mostrar a cada cotitular SU deuda, el PIN compartido no alcanza: haría falta una verificación por persona (por ejemplo, un código propio de cada dueño).

## Dependencias y cadena de suministro
- 11 dependencias de ejecución, 14 de desarrollo; `package-lock.json` versionado.
- `npm audit` final: 3 altas, todas la misma cadena (`prisma` CLI → `@prisma/config` → `effect`), sin camino desde datos de usuarios. `@prisma/client` declara la CLI como dependencia par, por eso aparece también con `--omit=dev`.
- El comando `npm run check` falla ante vulnerabilidades **críticas** de producción.
