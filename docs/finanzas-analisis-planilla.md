# Análisis de la planilla «BT Nº - BARRICA GENERICA AMIGOS.xlsx»

Referencia para el módulo financiero. La planilla **no** es un mecanismo de carga: se usa solo para
entender el modelo de negocio y sembrar el catálogo inicial de precios. Nada de lo que sigue crea
saldos ni pagos de clientes (la planilla no contiene ninguno: es una plantilla vacía).

Archivo: creado 2021-03-03, última modificación 2026-10-26. Sin comentarios, validaciones, filas
ocultas ni nombres definidos.

## 1. Estructura

Es **una planilla por barrica** («BT Nº» = barrica número…). Cinco hojas:

| Hoja | Contenido |
|---|---|
| `BT Nº - AÑO 1` … `AÑO 4` | Misma grilla en las cuatro: encabezado de la barrica, tabla de costos del año y libro de pagos con saldo arrastrado. |
| `RESUMEN` | Una fila por año (dueño, Nº, barrica, vino, llenado, fraccionado, botellas) y el saldo final (`I5` = saldo de AÑO 4). |

Encabezado (fila 1, valores en fila 2, vacíos en la plantilla): `NOMBRE PROPIETARIO`, `BARRICA Nº`,
`LLENADO` (fecha), `FRACCIONADO` (fecha), `BOTELLAS`. Las hojas 2–4 y RESUMEN toman dueño y número
de la hoja 1.

## 2. Tabla de costos — «COSTOS (sin IVA)», todo en USD

| Fila | Concepto | Cant. | Precio unit. | Año 1 | Año 2 | Año 3 | Año 4 |
|---|---|---:|---:|---:|---:|---:|---:|
| 6 | *(sin rótulo; RESUMEN la llama BARRICA)* | 1 | 1.907,36 | 1.907,36 | «SE REUSA BARRICA» (0) | idem (0) | ver §5-b |
| 7 | *(sin rótulo; RESUMEN la llama VINO)* | 225 | 2,50 | 562,50 | 562,50 | 562,50 | 562,50 |
| 8 | Mantenimiento Mensual | 12 | 60,00 | 720,00 | 720,00 | 720,00 | 720,00 |
| 9 | Botella | 300 | 1,10 | 330,00 | 330,00 | 330,00 | 330,00 |
| 10 | Tapón | 300 | 0,40 | 120,00 | 120,00 | 120,00 | 120,00 |
| 11 | Fraccionamiento | 300 | 0,55 | 165,00 | 165,00 | 165,00 | 165,00 |
| 12 | LACRE | — | 0,15 | 0 | 0 | 0 | 0 |
| 13 | ETIQUETADO | — | 0,25 | 0 | 0 | 0 | 0 |
| 14 | otros insumos | — | 1,07 | 0 | 0 | 0 | 0 |
| 15 | **TOTAL** | | | **3.804,86** | **1.897,50** | **1.897,50** | **2.057,50** |

Fórmulas: cada subtotal es `cantidad × precio`; el total es `SUM` de la columna. Única rareza:
`D6 = C6*127/127` (no hace nada; probablemente resto de una conversión a pesos con TC 127).

Lectura de los conceptos:

- **Barrica (fila 6)** — compra única, año 1. Se reutiliza en los años siguientes. Concepto de la
  **barrica** (permanente), no de cada vino.
- **Vino (fila 7)** — 225 litros × USD 2,50 por litro, **cada año**: concepto de cada **producción**
  (cantidad = litros; coincide con `WineProject.volumeLiters` / barrica de 225 L).
- **Mantenimiento** — USD 60 por mes × 12 = USD 720 por año. Recurrente, de la **barrica**.
- **Botella, Tapón, Fraccionamiento** — por botella, 300 botellas por año (300 × 0,75 L = 225 L):
  concepto de cada **embotellado** (cantidad = `BottlingRecord.bottleCount`).
- **Lacre, Etiquetado, Otros insumos** — precio por botella sin cantidad cargada: **opcionales**,
  en cero en la plantilla.

Implica **un vino y un embotellado de 300 botellas por año**, durante 4 años. Costo total por botella
en años sin compra de barrica: 1.897,50 / 300 = USD 6,325.

No hay descuentos, recargos, intereses, IVA calculado ni excepciones por cliente.

## 3. Libro de pagos — «PAGOS»

Columnas: `FECHA`, `DETALLE`, `PAGO USD`, `TC BLUE`, `MONTO EN $`, `TC OFICIAL`, `DOLARES OFICIAL`.

- Primera(s) fila(s): saldo que viene del año anterior (en AÑO 1, el total del año 1) y el total del
  año en curso, ambos en `DOLARES OFICIAL`.
- `SALDO U$D OFICIAL = SUM(G24:G31)`. Para que un pago reduzca el saldo tiene que cargarse **negativo**
  en `DOLARES OFICIAL`.
- Las filas de pago están vacías y **sin fórmulas**. La conversión se infiere solo por los títulos:
  `PAGO USD × TC BLUE = MONTO EN $` y `MONTO EN $ ÷ TC OFICIAL = DOLARES OFICIAL`.
- El saldo se arrastra de año en año: lo impago se acumula (plantilla vacía: 3.804,86 → 5.702,36 →
  7.599,86 → 9.657,36).

## 4. Cronograma de pagos

**No hay cronograma de cuotas.** No aparecen porcentajes, cuotas, hitos, fechas de vencimiento ni
frecuencias, salvo que:

- se carga **un total por año** (año 1 con barrica; años 2–4 sin barrica);
- el mantenimiento se expresa como mensual pero se suma como anual.

Lo que la planilla sí respalda como «plantilla de plan»: un plan de 4 años con los conceptos del §2 por
año. Cuándo se cobra cada concepto dentro del año (por adelantado, al llenar, al fraccionar, mensual)
no está en la planilla.

## 5. Ambigüedades a resolver antes de implementar reglas que afecten saldos

a. **¿Precio o costo?** El título dice «COSTOS (sin IVA)», pero la planilla es por dueño y calcula su
   saldo, así que parecen ser los importes que se le cobran. ¿Son precios al cliente? ¿Hay margen
   aparte? ¿Se suma IVA (21 %) al facturar? ¿«AMIGOS» es una lista de precios especial (y existe otra)?
b. **Barrica en el año 4.** En la hoja AÑO 1 la columna AÑO 4 dice «SE REUSA BARRICA», pero la hoja
   AÑO 4 cobra 1 × USD 160 en esa fila. **Resuelto (03/12/2026):** la bodega confirmó que son
   «Renovadores». Se cargó como concepto `renovadores` (USD 160, una vez por vino, plantilla «Año 4»).
c. **Monedas y pagos.** ¿El saldo se lleva siempre en USD? ¿El cliente paga en USD o en pesos? Si paga
   USD, ¿se le acredita `USD × blue ÷ oficial` (más de lo que pagó)? ¿De dónde salen los tipos de
   cambio y en qué fecha? El código actual prohíbe convertir monedas; esto lo cambia.
d. **Vencimientos.** ¿Cuándo vence cada concepto? ¿El año se cobra por adelantado, en cuotas, o cada
   concepto en su hito (barrica al firmar, vino al llenar, mantenimiento mensual, botellas al fraccionar)?
e. **Botellas reales vs. estimadas.** ¿Se cobra por 300 o por las botellas realmente obtenidas?
   (`bottleCount` puede estar marcado como estimado.)
f. **Rótulos vacíos.** Confirmar que la fila 6 es «Barrica» y la 7 «Vino (por litro)».
g. **1.907,36.** ¿Es el precio vigente para nuevos contratos? (El valor no redondo sugiere una
   conversión desde otra moneda.)
h. **Después del año 4.** ¿El contrato termina, se renueva, se cobra otra barrica?
i. **Barricas compartidas.** La planilla tiene un solo dueño. ¿Cómo se reparte entre varios dueños?
j. **Opcionales** (lacre, etiquetado, otros): ¿por botella y a pedido del cliente?

## 6. Relación con lo que ya existe

- `src/lib/finance/*` y `docs/finanzas.md` (fase 1, rama `feature/mi-cuenta`): panel del cliente con
  PIN de refuerzo y cálculo puro de saldos. La «fase 2» allí descrita (importar la planilla) **queda
  descartada**: los cargos y pagos se gestionarán desde el panel de administración.
- `docs/finanzas-propuesta-esquema.sql` (borrador no aplicado) asume importación (`source`,
  `externalId`, `FinanceImport`); hay que rehacerlo para catálogo, plantillas, cargos con snapshot de
  precio, pagos y aplicaciones.
- Encajes ya resueltos en el modelo: barrica permanente (`Barrel`) con producciones (`WineProject`),
  embotellado (`BottlingRecord.bottleCount`), dueños múltiples (`BarrelOwnership`), `AuditLog`.
- `Notification` existe pero solo como registro por producción (sin envío de emails).

## 7. Catálogo inicial propuesto (solo valores verificados en la planilla)

| Clave | Concepto | Precio | Unidad | Se asocia a | Frecuencia |
|---|---|---:|---|---|---|
| `barrel_purchase` | Barrica | USD 1.907,36 | barrica | barrica | única |
| `wine_liter` | Vino | USD 2,50 | litro | producción | por producción |
| `maintenance` | Mantenimiento | USD 60,00 | mes | barrica | periódico (12 meses por período) |
| `renovadores` | Renovadores | USD 160,00 | unidad | producción | una vez por vino (año 4) |
| `bottle` | Botella | USD 1,10 | botella | embotellado | por embotellado |
| `cork` | Tapón | USD 0,40 | botella | embotellado | por embotellado |
| `bottling_service` | Fraccionamiento | USD 0,55 | botella | embotellado | por embotellado |
| `wax_seal` | Lacre (opcional) | USD 0,15 | botella | embotellado | opcional |
| `labeling` | Etiquetado (opcional) | USD 0,25 | botella | embotellado | opcional |
| `other_supplies` | Otros insumos (opcional) | USD 1,07 | botella | embotellado | opcional |

Todos «sin IVA» hasta que se resuelva §5-a. Las claves finales son las de `prisma/finance-catalog.ts`.
