# Auditoría financiera y de base de datos

## Fundamentos verificados
- **Montos enteros:** todo importe se guarda en unidades menores (`BigInt` en centavos) y las cantidades en milésimas; no hay cálculos con decimales de punto flotante en el servidor.
- **Monedas:** nunca se suman ni convierten automáticamente. Imputar un pago en otra moneda exige tipo de cambio, fecha y fuente documentados.
- **Precios históricos:** cada cargo guarda una foto del precio (origen, versión); cambiar el catálogo no modifica cargos existentes.
- **Pagos informados por el cliente:** quedan «pendientes» y no reducen el saldo hasta que Dirección los confirma.
- **Solicitudes de pago:** no crean deuda nueva; se calculan sobre obligaciones existentes.
- **Estimados:** las obligaciones «programadas» se muestran aparte y no cuentan como deuda.

## Escenarios del pedido y dónde se prueban
`service.test.ts` = pruebas existentes; `concurrency.test.ts` = nuevas de esta auditoría; E2E = navegador sobre datos ficticios.

| # | Escenario | Prueba | Estado |
|---|---|---|---|
| 1 | Compra totalmente pagada | service «full, partial…» | Pasa |
| 2 | Mantenimiento impago | E2E (Mantenimiento 2027 pendiente) | Pasa |
| 3 | Pago parcial | service + concurrency (ledger) + E2E (500 de 1.200) | Pasa |
| 4 | Varios pagos a una obligación | service + concurrency (ledger) | Pasa |
| 5 | Un pago a varias obligaciones | service + concurrency (ledger) | Pasa |
| 6 | Adelanto → saldo a favor | service «excess stays as credit» + ledger (USD 20) | Pasa |
| 7 | Vencido | service + ledger + E2E (USD 700 vencido) | Pasa |
| 8 | Cargo anulado | service + ledger | Pasa |
| 9 | Pago revertido | service + ledger | Pasa |
| 10 | Precio especial del cliente | service «customer special prices» | Pasa |
| 11 | Actualización de catálogo | service «changing the catalog price…» | Pasa |
| 12 | Cargo histórico conserva precio | ídem | Pasa |
| 13 | Cliente con varias barricas | service «consolidated account» | Pasa |
| 14–15 | Barrica con varios responsables, partes desiguales | service «unequal shares» | Pasa |
| 16 | Varias monedas | ledger (USD + ARS separados) | Pasa |
| 17 | Imputación entre monedas inválida | service «need a documented rate» | Pasa |
| 18 | Pago enviado dos veces | concurrency (misma clave, en paralelo → 1 registro) | Pasa |
| 19 | Pagos simultáneos | concurrency (3 pagos por el total → 1 aceptado) | Pasa |
| 20 | Saldo inicial sin duplicar | service «opening balance» | Pasa |
| 21 | Nueva producción no repite la compra de barrica | service «does not duplicate the barrel purchase» | Pasa |
| 22 | Solicitud de pago no duplica deuda | service «a request never duplicates» | Pasa |
| 23 | Pago no confirmado no cuenta | service + ledger | Pasa |
| 24 | Reportes coinciden con registros | E2E: panel cliente = cuentas = resumen = Excel | Pasa |
| 25 | Acceso a la cuenta de otro cliente | E2E (cotitulares) + revisión de código | Pasa |
| — | Devolución + imputación del mismo saldo | concurrency (FIN-01) | **Fallaba → corregido** |
| — | Anulación + pago simultáneos | concurrency (FIN-02) | **Fallaba → corregido** |

### Valores esperados calculados a mano (prueba «scenario ledger»)
Cargos A = 300, B = 120 (vencido), C = 50 (anulado), D = ARS 90.000.
Pagos: 100 → A; 250 → 200 a A + 30 a B (20 quedan a favor); 40 → B y luego revertido; 90 informado sin confirmar; ARS 40.000 → D.
Esperado: USD cargado 420, pagado 330, saldo 90 (todo vencido), saldo a favor 20; ARS saldo 50.000; C con saldo 0. **Coincide.**

### Conciliación entre pantallas (E2E, datos ficticios)
| Cliente | Cargos | Pagado | Saldo | Vencido |
|---|---|---|---|---|
| Prueba Carla (barrica AUD-002) | 1.500 | 500 | 1.000 | 700 |
| Prueba Ana (CS-024, compartida) | 700 | 0 | 700 | 0 |
| Prueba Beto (CS-024, compartida) | 450 | 0 | 450 | 0 |
| **Total USD** | **2.650** | **500** | **2.150** | **700** |

Iguales en: panel del cliente (Carla), Cuentas, Resumen («Por cobrar» 2.150, «Vencido» 700, «Cobrado» 500) y Excel (hojas «Resumen por cliente», «Resumen por barrica», «Cargos»). La barrica compartida aparece una sola vez (1.150) con ambos dueños. En el Excel los importes y fechas son celdas numéricas, no texto; no contiene fórmulas.

## Base de datos
- 46 modelos, claves foráneas en todas las relaciones. En finanzas, `Restrict` impide borrar conceptos, barricas o vinos con cargos (protege el historial).
- Invariante «una sola asignación activa por dueño y barrica»: índice único parcial escrito a mano en la migración inicial.
- Concurrencia: regalos y asignaciones bloquean el vino (`FOR UPDATE`); pagos bloquean obligaciones; devoluciones e imputaciones comparten un bloqueo consultivo por cliente y moneda (FIN-01); anulaciones bloquean cargo y obligaciones (FIN-02).
- Borrado: el único borrado en cascada amplio era el de clientes (DATA-01, corregido). Dueños y asignaciones se terminan, no se borran.
- Migraciones: todas aditivas; ninguna destructiva. Pendiente de aplicar en la base real: `20261203000000_finance` (requiere aprobación). La base real tiene aplicadas las 6 anteriores.
- No se buscaron registros huérfanos en la base real: hacerlo de forma confiable requiere consultas sobre datos reales de clientes; se dejó fuera para no tocar datos reales. Se puede hacer con una consulta de solo lectura si Dirección lo autoriza.
