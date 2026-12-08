// Labels of the catalog's option values (plain module: usable from server and client components).
export const CATEGORY_LABELS: Record<string, string> = { barrel: "Barrica", maintenance: "Mantenimiento", wine: "Vino", bottling: "Embotellado", optional: "Opcional", service: "Servicio", other: "Otro" };
export const UNIT_LABELS: Record<string, string> = { barrel: "Barrica", liter: "Litro", month: "Mes", bottle: "Botella", unit: "Unidad" };
export const ATTACH_LABELS: Record<string, string> = { barrel: "La barrica", production: "Un vino (producción)", none: "Ninguno (general)" };
export const FREQ_LABELS: Record<string, string> = { once: "Una vez por barrica", monthly: "Periódico (por período)", per_production: "Una vez por vino", on_demand: "A pedido (sin control de duplicados)" };
export const TRIGGER_LABELS: Record<string, string> = { ownership_start: "Al comprar la barrica", production_start: "Al iniciar un vino", bottling: "Al embotellar", periodic: "Periódicamente", manual: "Manual" };
export const QSOURCE_LABELS: Record<string, string> = { fixed: "Cantidad fija", production_liters: "Litros del vino", bottling_bottles: "Botellas del embotellado" };
