# Finanzas y cobranzas

Módulo de administración financiera de las barricas: catálogo de precios con historial, plantillas,
cargos (con instantánea del precio), cuotas, pagos e imputaciones, solicitudes de pago, avisos de pago
del cliente, proyección de cobros, exportación a Excel y el panel privado del cliente
«Información financiera».

**Estado:** implementado y probado en esquemas temporales. **La migración
`prisma/migrations/20261203000000_finance` no está aplicada en la base real** y el panel del cliente
sigue sin datos hasta configurar `FINANCE_SOURCE=database` (ver «Puesta en marcha»).

La planilla «BT Nº – BARRICA GENERICA AMIGOS.xlsx» es **solo referencia**: de ella salen los precios
iniciales del catálogo y las plantillas (análisis en `docs/finanzas-analisis-planilla.md`). No existe
importación de planillas: todo se carga desde el panel.

## Decisiones de diseño

| Tema | Decisión |
|---|---|
| Cliente financiero | El **dueño** (`Owner`). Una barrica puede tener varios dueños (`BarrelOwnership`), con reparto desigual. La «cuenta» de un cliente agrupa todas sus barricas. |
| Cargo vs. deuda | `FinCharge` = lo que se cargó (con instantánea de precio, cantidad, descuento). `FinObligation` = la parte de **un** dueño en **una** cuota. La suma de las obligaciones es siempre igual al total del cargo (lo garantiza la base con CHECKs). |
| Reparto | Nunca se asume partes iguales. Por defecto: el reparto configurado en la barrica (`FinResponsibility`) o 100 % al único dueño activo. Barrica compartida sin reparto → hay que indicarlo. |
| Estados | Derivados, no guardados: *Programado* (estimado, no exigible), *Pendiente*, *Pago parcial*, *Pagado*, *Vencido* (solo con vencimiento conocido y anterior a hoy, hora Argentina), *Anulado*. |
| Dinero | Enteros en unidades menores (centavos); cantidades en milésimas; redondeo half-up con BigInt. **Nunca** se suman monedas distintas. |
| Tipo de cambio | Solo explícito, por imputación: tasa + fecha + fuente, escritos por el personal. Sin proveedor automático (requeriría aprobación). |
| Precios | **Precios generales** para todos (tabla editable en Precios, se guardan todos juntos). **Precios especiales** por cliente: descuento general en % y, por concepto, precio fijo o % de descuento. Jerarquía: vino > barrica > regla del cliente para el concepto > descuento general del cliente > precio general; en el cargo se puede cambiar a mano (queda «Precio ingresado a mano»). Cambiar un precio crea una versión nueva con vigencia: los cargos ya generados no cambian. |
| Duplicados | Por frecuencia del concepto: *una vez por barrica*, *una vez por vino*, *periódico* (períodos que no se superponen), *a pedido* (sin control). Se aplica con un bloqueo `pg_advisory_xact_lock` + índice único parcial sobre `dedupeKey` de cargos activos. |
| Idempotencia | Cada operación (cargo, plantilla, lote, saldo inicial) lleva una clave (`FinOperation.idempotencyKey`); reintentar no duplica. Los pagos también (`FinPayment.idempotencyKey`). Todo dentro de una transacción: o se registra completo o nada. |
| Pagos | Pueden ser parciales, cubrir varios conceptos o dejar saldo a favor (solo si se marca). Se sugiere imputar a lo más antiguo de la misma moneda. Un pago pendiente no imputa nada; recién al confirmarlo. Saldo a favor = pagos confirmados − imputaciones activas − devoluciones. |
| Solicitudes de pago | Piden el pago de conceptos existentes. **No crean ni anulan deuda.** Compartir (copiar / WhatsApp / email) registra «compartida», nunca «entregada». El texto aclara «Este mensaje no es una factura». |
| Avisos del cliente | «Informar un pago» crea un pago **pendiente** (con comprobante opcional, imagen o PDF ≤ 5 MB). No cambia el saldo hasta que el personal lo confirma. Máximo 5 pendientes por barrica. |
| Fiscal | Nada de esto es factura ni comprobante fiscal. Fuera de alcance: ARCA, facturación, pasarelas de pago, integración bancaria. |

## Permisos

Definidos en `src/lib/finance/permissions.ts` y verificados **en el servidor** en cada acción y página.

| Permiso | Dirección (`owner_admin`) | Comercial | Enología |
|---|:-:|:-:|:-:|
| Ver finanzas | ✓ | ✓ | — |
| Catálogo, plantillas, medios e instrucciones de pago | ✓ | — | — |
| Generar cargos / plantillas / lotes / reparto de barrica | ✓ | ✓ | — |
| Solicitudes de pago | ✓ | ✓ | — |
| Registrar pagos | ✓ (quedan confirmados) | ✓ (quedan **pendientes**) | — |
| Confirmar / rechazar pagos, imputar saldo a favor | ✓ | — | — |
| Anular cargos, revertir pagos, devoluciones | ✓ | — | — |
| Exportar a Excel | ✓ | — | — |
| Auditoría | ✓ | — | — |

## Pantallas (Panel → Finanzas)

- **Resumen** (`/dashboard/finanzas`): KPIs por moneda (por cobrar, vencido, vence en 30 días, estimado,
  cobrado), pagos a confirmar, accesos rápidos y próximos vencimientos.
- **Cuentas** y **cuenta del cliente**: agrupada por barrica → cargos de la barrica / vino actual /
  vinos anteriores; pagos, devoluciones, solicitudes, notas internas e historial.
- **Cargos** (`/movimientos`): todo lo cobrado a cada cliente, concepto por concepto (obligaciones), con filtros (cliente, barrica, vino, concepto,
  moneda, estado, vencimientos, año, vino actual/anteriores) y exportación de lo filtrado.
- **Cobros**, **Solicitudes**, **Proyección** (semana / mes / trimestre / año; cobrado, vencido,
  confirmado y estimado por separado), **Precios** (precios generales en una tabla; **Precios especiales**
  por cliente en `/catalogo/especiales`; opciones avanzadas: historial, precios por barrica o vino, configuración de
  conceptos; medios e instrucciones de pago), **Plantillas** (editor y «Aplicar» con vista previa editable), **Auditoría**.
- **Generar cargo**, **Registrar pago**, **Saldo inicial**, **Mantenimiento anual en lote**, **Exportar**.
- En la ficha de cada barrica: tarjeta «Finanzas de la barrica» (totales, accesos, reparto entre dueños).

### Saldo inicial (puesta en marcha)

Dos caminos, documentados en la propia pantalla: (1) cargar los conceptos históricos de catálogo (con
su protección de duplicados) y los pagos históricos; o (2) un saldo neto por cliente como concepto
libre «Saldo inicial al …». Avisa si el cliente ya tiene saldos iniciales. No se crean datos ficticios.

### Mantenimiento anual en lote

Vista previa de todas las barricas con dueño activo: responsables, precio sugerido (editable por fila),
total por moneda. Se excluyen solas las barricas ya cobradas en un período superpuesto y las
compartidas sin reparto definido. Una sola operación transaccional e idempotente.

## Panel del cliente «Información financiera»

En `/wine/[token]`, plegado por defecto. Reglas que se mantienen de la fase anterior:

1. La página no contiene montos ni estados; el panel pide **otra vez el PIN** (step-up, mismo límite de
   intentos) y la información vive solo en el estado del componente.
2. Con `FINANCE_SOURCE=database` la fuente es este módulo (`src/lib/finance/source.ts`). Nunca se envían
   notas internas, origen del precio, versiones del catálogo, conceptos marcados «no visible para el
   cliente», cargos anulados ni datos de otra barrica.
3. **Barricas compartidas:** el PIN es de la barrica y no identifica a la persona. Cada obligación es de
   un dueño, así que en una barrica con más de un dueño activo los conceptos individuales **no se
   muestran** y el panel lo explica. (Ver preguntas abiertas.)
4. Secciones: resumen por moneda, próximos vencimientos, detalle, historial de pagos, solicitudes de
   pago activas, gastos futuros estimados (aparte, no suman), pagos informados en revisión, cómo pagar
   (instrucciones configuradas) e «Informar un pago».
5. «Informar un pago» usa un permiso firmado de 30 minutos (`report-grant.ts`) emitido tras el PIN,
   atado a la barrica y a la versión de sesión. Los comprobantes se guardan como `proof-*` y **solo el
   personal** puede abrirlos (`/uploads/[name]`); los PDF se sirven como descarga con `sandbox`.

## Exportación a Excel

`/dashboard/finanzas/exportar` → `.xlsx` generado sin dependencias (`src/lib/finance/xlsx.ts`), con
celdas numéricas y de fecha reales, encabezado fijo y filtros. Hojas: Información (fecha, autor,
alcance, filtros), Resumen por cliente, Resumen por barrica, Conceptos, Cobros, Solicitudes de pago,
Catálogo de precios, Próximos cobros. Totales por moneda, con las mismas reglas que las pantallas.
Cada descarga queda en la auditoría (`finance.export_downloaded`). Excel es solo salida.

## Auditoría

Todas las escrituras registran `AuditLog` con acciones `finance.*` (etiquetas en
`src/lib/finance/labels.ts`), dentro de la misma transacción que el cambio.

## Archivos

| Archivo | Rol |
|---|---|
| `prisma/schema.prisma` (modelos `Fin*`) y `prisma/migrations/20261203000000_finance/` | Modelo, CHECKs, índices únicos parciales, RLS y revocación de privilegios de la Data API. |
| `prisma/finance-catalog.ts` | Catálogo inicial (precios de la planilla, sin IVA), 3 plantillas, 2 medios de pago. Solo crea lo que falta. `npm run db:finance`. |
| `src/lib/finance/money.ts`, `rules.ts` | Dinero, fechas, reparto, cuotas, duplicados, precios, imputación. Puro, con tests. |
| `src/lib/finance/service.ts` | Escrituras transaccionales y auditadas. Tests contra base temporal. |
| `src/lib/finance/queries.ts`, `filters.ts`, `reports.ts`, `xlsx.ts` | Lecturas, filtros compartidos pantalla/Excel, reporte, escritor XLSX. |
| `src/lib/actions/finance.ts` | Server actions del personal (permiso verificado en cada una). |
| `src/lib/actions/account.ts`, `src/lib/finance/source.ts`, `compute.ts` | Panel del cliente. |
| `src/app/dashboard/finanzas/**`, `src/components/finance/**` | Pantallas. |

## Puesta en marcha (requiere autorización)

1. Revisar y aplicar la migración en la base real: `npm run db:migrate`. **No se aplicó.**
2. Cargar el catálogo: `npm run db:finance` (o `npm run db:seed`). Revisar precios en Precios.
3. Configurar instrucciones de pago (Precios → Instrucciones de pago) y, por barrica compartida, el
   reparto entre dueños.
4. Cargar saldos iniciales reales.
5. Recién entonces, `FINANCE_SOURCE=database` en el entorno para mostrar el panel a los clientes.

## Pruebas

`npm test`: `rules.test.ts` (dinero, reparto, cuotas, duplicados, precios, imputación; reproduce los
totales de la planilla: año 1 USD 3.804,86 y año 4 USD 2.057,50), `service.test.ts` (escenarios
obligatorios contra un esquema temporal), `compute.test.ts` (panel del cliente) y `xlsx.test.ts`
(paquete válido, CRC, celdas tipadas).

## Preguntas abiertas

- **IVA / precio vs. costo** (planilla §5-a): los precios están cargados «sin IVA».
- **Barricas compartidas en el panel del cliente**: hoy se ocultan los conceptos individuales. Mostrar a
  cada dueño lo suyo requiere identificar al dueño (PIN o acceso por dueño).
- **Vencimientos por concepto** (§5-d): las plantillas no traen vencimientos; se fijan al aplicarlas.
- **Botellas reales vs. estimadas** (§5-e): la cantidad sugerida usa el último embotellado (marcado si es
  estimado) y es editable.
- **Pagos en pesos de deudas en USD** (§5-c): se soportan con tipo de cambio explícito por imputación;
  falta definir la regla comercial (blue / oficial).
- **Después del año 4** (§5-h) y opcionales (§5-j).
