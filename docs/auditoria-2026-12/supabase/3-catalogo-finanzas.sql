-- PASO 3 — CARGAR EL CATÁLOGO INICIAL DE FINANZAS
-- Hacer DESPUÉS del paso 2. Pegar todo en Supabase → SQL Editor → Run.
-- Es lo mismo que `npm run db:finance`: 10 conceptos con su precio (USD, sin IVA, de la planilla
-- del 2026-10-26), 3 plantillas y 2 medios de pago.
-- NO crea clientes, cargos, pagos ni saldos.
-- Se puede correr más de una vez: lo que ya existe no se toca ni se duplica.

BEGIN;
SET LOCAL search_path TO "public";

DO $guard$
BEGIN
  IF to_regclass('"FinConcept"') IS NULL THEN
    RAISE EXCEPTION 'Primero hay que hacer el paso 2 (instalar finanzas). No se hizo nada.';
  END IF;
END
$guard$;

-- Conceptos
INSERT INTO "FinConcept" (id, key, name, description, category, unit, "attachTo", "billingFrequency", "billingTrigger", "quantitySource", "defaultQuantity", "customerVisible", "internalNotes", "sortOrder", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'barrel_purchase', 'Barrica', 'Compra de la barrica. Se cobra una sola vez: en los años siguientes la barrica se reutiliza.', 'barrel', 'barrel', 'barrel', 'once', 'ownership_start', 'fixed', 1, true, 'Planilla, fila 6 (sin rótulo; RESUMEN la llama BARRICA). Año 1: 1 × 1.907,36. Años 2 y 3: «SE REUSA BARRICA».', 10, now()),
  (gen_random_uuid()::text, 'renovadores', 'Renovadores', 'Renovadores para la barrica.', 'barrel', 'barrel', 'production', 'per_production', 'production_start', 'fixed', 1, true, 'Planilla, hoja AÑO 4, fila 6: 1 × 160. Confirmado por la bodega como «Renovadores» (03/12/2026). Se cobra como máximo una vez por vino.', 20, now()),
  (gen_random_uuid()::text, 'wine_liter', 'Vino', 'Vino para llenar la barrica, por litro.', 'wine', 'liter', 'production', 'per_production', 'production_start', 'production_liters', 225, true, 'Planilla, fila 7 (sin rótulo; RESUMEN la llama VINO): 225 L × 2,50 cada año.', 30, now()),
  (gen_random_uuid()::text, 'maintenance', 'Mantenimiento', 'Mantenimiento mensual de la barrica.', 'maintenance', 'month', 'barrel', 'monthly', 'periodic', 'fixed', 12, true, 'Planilla, «Mantenimiento Mensual»: 12 × 60 = 720 por año.', 40, now()),
  (gen_random_uuid()::text, 'bottle', 'Botella', 'Botellas para el embotellado.', 'bottling', 'bottle', 'production', 'per_production', 'bottling', 'bottling_bottles', 300, true, 'Planilla: 300 × 1,10.', 50, now()),
  (gen_random_uuid()::text, 'cork', 'Tapón', 'Tapones para el embotellado.', 'bottling', 'bottle', 'production', 'per_production', 'bottling', 'bottling_bottles', 300, true, 'Planilla: 300 × 0,40.', 60, now()),
  (gen_random_uuid()::text, 'bottling_service', 'Fraccionamiento', 'Servicio de embotellado (fraccionamiento).', 'bottling', 'bottle', 'production', 'per_production', 'bottling', 'bottling_bottles', 300, true, 'Planilla: 300 × 0,55.', 70, now()),
  (gen_random_uuid()::text, 'wax_seal', 'Lacre', 'Lacre por botella (opcional).', 'optional', 'bottle', 'production', 'per_production', 'bottling', 'bottling_bottles', 300, true, 'Planilla: precio 0,15 sin cantidad cargada (opcional, en cero en la plantilla).', 80, now()),
  (gen_random_uuid()::text, 'labeling', 'Etiquetado', 'Etiquetado por botella (opcional).', 'optional', 'bottle', 'production', 'per_production', 'bottling', 'bottling_bottles', 300, true, 'Planilla: precio 0,25 sin cantidad cargada (opcional, en cero en la plantilla).', 90, now()),
  (gen_random_uuid()::text, 'other_supplies', 'Otros insumos', 'Otros insumos por botella (opcional).', 'optional', 'bottle', 'production', 'per_production', 'bottling', 'bottling_bottles', 300, true, 'Planilla: precio 1,07 sin cantidad cargada (opcional, en cero en la plantilla).', 100, now())
ON CONFLICT (key) DO NOTHING;

-- Precio inicial de cada concepto (solo si el concepto todavía no tiene ningún precio)
INSERT INTO "FinPrice" (id, "conceptId", version, currency, "unitPriceMinor", "effectiveFrom", note)
SELECT gen_random_uuid()::text, c.id, 1, 'USD', v.minor, DATE '2026-10-26', 'Planilla «BT Nº - BARRICA GENERICA AMIGOS» (modificada el 26/10/2026). Precio sin IVA.'
  FROM (VALUES
  ('barrel_purchase', 190736),
  ('renovadores', 16000),
  ('wine_liter', 250),
  ('maintenance', 6000),
  ('bottle', 110),
  ('cork', 40),
  ('bottling_service', 55),
  ('wax_seal', 15),
  ('labeling', 25),
  ('other_supplies', 107)
  ) AS v(key, minor)
  JOIN "FinConcept" c ON c.key = v.key
 WHERE NOT EXISTS (SELECT 1 FROM "FinPrice" p WHERE p."conceptId" = c.id);

-- Plantilla: Año 1 — barrica nueva
WITH t AS (
  INSERT INTO "FinTemplate" (id, name, description, "appliesTo", active, "updatedAt")
  SELECT gen_random_uuid()::text, 'Año 1 — barrica nueva', 'Planilla, hoja AÑO 1: barrica, vino, 12 meses de mantenimiento y embotellado de 300 botellas (USD 3.804,86 sin IVA). Lacre, etiquetado y otros insumos quedan sin marcar.', 'production', true, now()
   WHERE NOT EXISTS (SELECT 1 FROM "FinTemplate" WHERE name = 'Año 1 — barrica nueva')
  RETURNING id
)
INSERT INTO "FinTemplateItem" (id, "templateId", "conceptId", "sortOrder", quantity, included, installments, "installmentIntervalMonths", "dueOffsetDays", estimated)
SELECT gen_random_uuid()::text, t.id, c.id, v.ord, NULL, v.included, 1, 1, NULL, false
  FROM t CROSS JOIN (VALUES
    ('barrel_purchase', 0, true),
    ('wine_liter', 1, true),
    ('maintenance', 2, true),
    ('bottle', 3, true),
    ('cork', 4, true),
    ('bottling_service', 5, true),
    ('wax_seal', 6, false),
    ('labeling', 7, false),
    ('other_supplies', 8, false)
  ) AS v(key, ord, included)
  JOIN "FinConcept" c ON c.key = v.key;

-- Plantilla: Años 2 y 3 — barrica reutilizada
WITH t AS (
  INSERT INTO "FinTemplate" (id, name, description, "appliesTo", active, "updatedAt")
  SELECT gen_random_uuid()::text, 'Años 2 y 3 — barrica reutilizada', 'Planilla, hojas AÑO 2 y AÑO 3: la barrica se reutiliza (USD 1.897,50 sin IVA). Opcionales sin marcar.', 'production', true, now()
   WHERE NOT EXISTS (SELECT 1 FROM "FinTemplate" WHERE name = 'Años 2 y 3 — barrica reutilizada')
  RETURNING id
)
INSERT INTO "FinTemplateItem" (id, "templateId", "conceptId", "sortOrder", quantity, included, installments, "installmentIntervalMonths", "dueOffsetDays", estimated)
SELECT gen_random_uuid()::text, t.id, c.id, v.ord, NULL, v.included, 1, 1, NULL, false
  FROM t CROSS JOIN (VALUES
    ('wine_liter', 0, true),
    ('maintenance', 1, true),
    ('bottle', 2, true),
    ('cork', 3, true),
    ('bottling_service', 4, true),
    ('wax_seal', 5, false),
    ('labeling', 6, false),
    ('other_supplies', 7, false)
  ) AS v(key, ord, included)
  JOIN "FinConcept" c ON c.key = v.key;

-- Plantilla: Año 4 — con renovadores
WITH t AS (
  INSERT INTO "FinTemplate" (id, name, description, "appliesTo", active, "updatedAt")
  SELECT gen_random_uuid()::text, 'Año 4 — con renovadores', 'Planilla, hoja AÑO 4: renovadores + vino, mantenimiento y embotellado (USD 2.057,50 sin IVA). Opcionales sin marcar.', 'production', true, now()
   WHERE NOT EXISTS (SELECT 1 FROM "FinTemplate" WHERE name = 'Año 4 — con renovadores')
  RETURNING id
)
INSERT INTO "FinTemplateItem" (id, "templateId", "conceptId", "sortOrder", quantity, included, installments, "installmentIntervalMonths", "dueOffsetDays", estimated)
SELECT gen_random_uuid()::text, t.id, c.id, v.ord, NULL, v.included, 1, 1, NULL, false
  FROM t CROSS JOIN (VALUES
    ('renovadores', 0, true),
    ('wine_liter', 1, true),
    ('maintenance', 2, true),
    ('bottle', 3, true),
    ('cork', 4, true),
    ('bottling_service', 5, true),
    ('wax_seal', 6, false),
    ('labeling', 7, false),
    ('other_supplies', 8, false)
  ) AS v(key, ord, included)
  JOIN "FinConcept" c ON c.key = v.key;

-- Medios de pago
INSERT INTO "FinPaymentMethod" (id, name, "sortOrder")
VALUES
  (gen_random_uuid()::text, 'Transferencia bancaria', 10),
  (gen_random_uuid()::text, 'Efectivo', 20)
ON CONFLICT (name) DO NOTHING;

COMMIT;
