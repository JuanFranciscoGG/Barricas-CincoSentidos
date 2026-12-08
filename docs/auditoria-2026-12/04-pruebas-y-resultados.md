# Pruebas ejecutadas y resultados

## Entorno
- Windows 11, Node 22.15, Next.js 16.4.6 (build de producción con `next start`), navegador Chromium del panel integrado.
- Base: proyecto Supabase existente, **siempre en esquemas temporales**, nunca en `public`:
  - pruebas automatizadas: un esquema `test_<segundos>_<hex>` por archivo, borrado al terminar (pase o falle); los que queden de una corrida cortada se borran solos en la corrida siguiente (OPS-02);
  - recorridos en navegador: esquema `audit_e2e` creado con `npx tsx scripts/audit/e2e-setup.ts` (datos 100 % ficticios: «Prueba Ana», «Prueba Beto», «Prueba Carla», PIN de prueba) y borrado con `--drop` al final.
- Lo único consultado en `public` fue el catálogo del sistema (RLS y permisos), en modo de solo lectura (`scripts/audit/check-data-api.ts`).

## Pruebas automatizadas
| | Línea base | Final |
|---|---|---|
| Pruebas | 232 | 251 |
| Pasan | 232 | 251 |
| Fallan | 0 | 0 |
| Omitidas | 0 | 0 |
| Duración | — | ~3 min (`--test-concurrency=4`) |

Nuevas: `src/lib/finance/concurrency.test.ts` (6), `src/lib/audit-2026-12.test.ts` (8), `src/lib/customer-delete.test.ts` (3), `src/lib/test-db.test.ts` (2).
Durante la auditoría hubo corridas fallidas por el límite de conexiones del pooler (TEST-01); se corrigió la configuración y la corrida final no tuvo fallos.

## Recorridos en navegador (E2E) — realizados
Herramienta: navegador del panel integrado (Chromium) dirigido paso a paso, más pruebas HTTP con `curl`. **No se instaló Playwright** (habría requerido descargar navegadores); queda recomendado para automatizar estos mismos recorridos.

Visitante sin acceso:
- `/dashboard`, `/dashboard/finanzas`, `/dashboard/owners`, `/dashboard/customers`, exportación → redirigen al login.
- `/uploads/proof-…pdf` → 404; recorrido de rutas `..%2F..%2F.env` → 404; token inexistente → 404.
- Página de barrica bloqueada: 12 KB, sin nombre del vino, del cliente, montos, número de barrica ni emails. Encabezados: `no-store`, `noindex`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`.

Cliente:
- PIN incorrecto → «PIN incorrecto.»; PIN correcto → barrica visible.
- Página desbloqueada sin datos financieros en el HTML; cookies `httpOnly` (no legibles desde JavaScript); nada sensible en `localStorage`.
- Panel financiero pide el PIN otra vez.
- Barrica compartida: no se ven los cargos individuales (USD 700 y 450); mensaje claro (UX-01 corregido y re-verificado).
- Barrica de un solo dueño: totales y detalle exactamente iguales a lo calculado a mano.

Dirección:
- Login; Cuentas, Resumen de finanzas y Excel conciliados (ver doc. 03).
- Excel: 8 hojas, 200 OK, `private, no-store`, adjunto; importes/fechas numéricos; 0 fórmulas.
- AUTH-01: con la sesión abierta, cambio de contraseña → acceso cortado (redirección y 403).
- DATA-01: cliente con vino → sin botón de borrar, con explicación.

Móvil (375 × 812): pantalla de PIN con teclado numérico, máximo 6 dígitos, botón de 51 px, sin desplazamiento horizontal; tablas del panel con desplazamiento interno, página sin desplazamiento horizontal.

## Rendimiento (línea base, sin optimizaciones)
Mediana de 3 pedidos desde el navegador local al build de producción, con la base en Supabase (región São Paulo) y datos mínimos:

| Página | ms |
|---|---|
| `/dashboard/barrels` | 307 |
| `/dashboard/finanzas/cuentas` | 813 |
| `/wine/[token]` (bloqueada) | 986 |
| `/dashboard/finanzas` | 990 |
| `/dashboard` | 1.307 |
| Exportación Excel | 1.894 |

Los tiempos están dominados por la latencia hacia la base remota. No se hicieron optimizaciones, así que **no se declaran mejoras**.

## No probado (y por qué)
- Volúmenes grandes (100 / 500 / 1.000 clientes, miles de movimientos) y pruebas de carga: no realizadas por tiempo; recomendadas antes de crecer.
- WebKit/Safari y dispositivos físicos iPhone/Android; lectura real de NFC: **no se realizaron**.
- Flujos de administración que escriben con formularios del panel (alta de cliente, barrica, operación con foto, embotellado, mantenimiento) no se recorrieron uno por uno en navegador; están cubiertos parcialmente por pruebas automatizadas existentes.
- Regalar botellas en navegador: el vino de prueba no estaba embotellado; la lógica está cubierta por las pruebas de `owners/service.test.ts`.
- Backups y restauración, HTTPS de producción, infraestructura: sin acceso (ver doc. 05).
- Lector de pantalla y contraste con herramienta automática: no ejecutados; solo revisión puntual (estados financieros con texto, no solo color).
- Módulo «Mantenimiento de barricas», «calendario financiero» y «alertas internas» como pantallas propias: no existen en el código actual (la «Proyección» y «Próximos vencimientos» cumplen parte de ese rol).
