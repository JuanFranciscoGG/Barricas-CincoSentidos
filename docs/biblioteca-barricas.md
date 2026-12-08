# Biblioteca de barricas y «Conocé tu barrica»

Módulo de conocimiento que vincula cada barrica física del inventario con información **documentada** sobre su tonelería, su modelo y su variante, y que la cuenta al cliente en la página de su barrica (`/wine/[token]`) como una historia en cinco capítulos.

- Detalle de las 82 líneas del inventario: [biblioteca-barricas-inventario.md](biblioteca-barricas-inventario.md) (y [CSV](biblioteca-barricas-inventario.csv), abre en Excel).
- Datos e investigación: `prisma/barrel-library-data.ts` (cada dato lleva su fuente; verificación: 2 dic 2026).

## Qué ve cada uno

| Quién | Dónde | Qué |
|---|---|---|
| Cliente (con PIN) | `/wine/[token]` → sección «Conocé tu barrica» | Título (modelo o tonelería), capítulos 1–5 desplegables, ficha técnica, fuentes oficiales. Nunca notas internas, niveles de confianza, otros dueños ni datos económicos. |
| Staff | Conocimiento → Biblioteca de barricas | Resumen, tonelerías, modelos, equivalencias, barricas físicas, vista previa del cliente. Solo lectura salvo administradores. |
| Administrador | Mismas pantallas | Crear/editar tonelerías, modelos, variantes, fuentes, capítulos; aprobar equivalencias; cargar denominación y año de cada barrica; identificación manual. Todo queda auditado. |

## Modelo de datos (migración `20261202000000_barrel_library`)

Tablas nuevas, separadas por capa de información:

- **Cooperage** — tonelería (datos institucionales, `matchTokens` para reconocerla en el inventario).
- **BarrelModel** — modelo o familia (`kind`), con madera, secado, tostado, capacidades y recomendaciones del fabricante.
- **BarrelModelVariant** — variante de un modelo (p. ej. tostado Fruité).
- **BarrelAlias** — equivalencia: una denominación interna **sin año** → tonelería / modelo / variante, con estado y la interpretación documentada de los códigos.
- **KnowledgeSource** — fuentes (URL, editor, tipo oficial/distribuidor/secundaria, idioma, qué dato respalda, fecha de consulta).
- **BarrelKnowledgeChapter** — texto de cada capítulo por capa (tonelería, modelo/familia, variante), con estado propio.

`Barrel` solo suma columnas opcionales: `inventoryName` (la denominación original, nunca se reescribe), `manufactureYear` + `manufactureYearConfirmed`, los tres vínculos (`ON DELETE SET NULL`) y `identificationStatus/Source/Note`. La migración no borra ni modifica nada existente, y habilita RLS y revoca `anon`/`authenticated` en las tablas nuevas como el resto del esquema.

## Reglas de identificación

1. Se normaliza la denominación (mayúsculas, sin acentos ni signos).
2. El **año** se lee solo del último número (`19` → 2019, `2024`); si no hay, queda vacío. Es un candidato: el cliente lo ve solo cuando el staff lo confirma.
3. La denominación sin año (`clave`) se busca en las **equivalencias aprobadas** (verificada o parcial). Una equivalencia aprobada se aplica sola a todas las barricas con esa clave y a las futuras.
4. Si no hay equivalencia, una palabra **inequívoca** de tonelería (p. ej. `NADALIE`, `GARBELLOTTO`) da identificación parcial (solo tonelería). `SM` no cuenta: puede ser Seguin Moreau o Saint Martin.
5. Lo demás queda **Pendiente de revisión** con sugerencias por parecido que **nunca se asignan solas**.
6. Una identificación manual no se pisa con la automática.

Estados: **Verificado** (modelo confirmado), **Identificación parcial** (solo tonelería, o modelo sin variante), **Pendiente de revisión**, **Sin identificar** (sin denominación).

## Reglas de publicación

- El cliente ve la historia solo si la barrica está verificada o parcial **y** la tonelería está publicada.
- Modelo y familia solo si están publicados; variante solo con identificación verificada.
- El capítulo 4 («qué la hace especial») nunca sale de la tonelería: sin modelo no se muestra.
- El capítulo 5 se compone en cada visita con la producción **actual** (variedad, añada, tiempo en barrica, número de uso). Las anteriores quedan en el historial; el texto del modelo no cambia. Siempre cierra aclarando que el aporte es potencial, no garantizado. No hay llamadas a IA.
- El seed publica solo lo marcado como publicable **y** con al menos una fuente oficial; lo demás queda en borrador.
- Imagen: se usa una foto propia de la cava, rotulada como ilustrativa. No se descargan ni enlazan imágenes de las tonelerías.

## Puesta en marcha (requiere autorización)

Nada de esto se aplicó a la base real.

1. `npm run db:migrate` — aplica la migración (no destructiva).
2. `npm run db:library` — carga tonelerías, modelos, variantes y equivalencias (create-if-missing: no pisa ediciones; seguro de re-ejecutar). También corre dentro de `db:seed`.
3. En **Biblioteca → Barricas físicas**, cargar la denominación del inventario de cada barrica (la app no crea barricas a partir del listado) y confirmar el año cuando corresponda.
4. Revisar **Equivalencias pendientes** (hoy: `FRAICHEUR`, `MERCURY FRANCE`, `NADALIE CHOISE NOISET`).

**Rollback:** ver el encabezado de `migration.sql` (eliminar las 6 tablas y las columnas nuevas de `Barrel`; no afecta datos previos).

## Informe final

**Cifras**

- 82 líneas de inventario, 39 denominaciones distintas sin año.
- 51 líneas verificadas, 28 con identificación parcial, 3 pendientes, 0 sin identificar.
- 8 tonelerías: Seguin Moreau, Nadalié, Mercurey, Garbellotto, Orion, Rousseau, Saint Martin, François Frères.
- 17 modelos y familias (1 familia + 16 modelos), 5 variantes.
- 39 equivalencias: 26 verificadas, 10 parciales, 3 pendientes.

**Códigos.** Con significado documentado por el fabricante: tostados Nadalié (LT, LT+, Noisette, LMT, MT, MT+, SHT, HT, AA) y François Frères (LX, MX, MX+, FX). **Sin documentación oficial, no se interpretan:** ML, MLO, M, RF, TMLO, F1, AO, MTTH, FO, BETA, TG, B, R y CLL. Mercurey usa CLL sin definirlo; en Saint Martin N°3, B/R probablemente sean los tostados para blancos/tintos, pero no está documentado.

**Datos a pedir a los proveedores** (detalle en el inventario, sección «Datos faltantes»):

- Seguin Moreau: duración del secado, códigos de tostado y origen del roble de ICÔNE Low Aroma y Elegance.
- Orion y Mercurey: año de fundación.
- Saint Martin: año de fundación (1922 vs. «depuis 1945») y ficha técnica legible (el PDF es una imagen escaneada).
- Rousseau: especificaciones de PIANO® (catálogo PDF no leído).
- Garbellotto: nombre de la línea de barrica.
- Todas: grabados y facturas de cada barrica para pasar parciales a verificadas.

**Decisiones de arquitectura**

- Se extendió «Conocimiento» y la página existente del cliente; no hay sistema paralelo. Se reutilizaron la sesión de staff, los roles, la auditoría y el acceso por PIN.
- Una ficha por tonelería, modelo y variante, compartida por todas las barricas físicas; las barricas nunca se fusionan.
- Equivalencias por clave sin año, para que una sola aprobación cubra todos los años.
- Estados como texto (igual que el resto del esquema) y RLS cerrado en las tablas nuevas.

**Pruebas**

- `match.test.ts` (22): normalización, año solo del final, modelo vs. variante, códigos ambiguos, `SM` ambiguo, sugerencias no asignadas, capítulo 5 sin promesas y sin repeticiones.
- `library.test.ts` (12, en esquema descartable): seed idempotente que respeta ediciones; denominaciones equivalentes y barricas homónimas separadas; año vacío y año confirmado; pendientes no asignados; aprobación reutilizada sin pisar identificaciones manuales; parcial = solo tonelería; familia sin variante; borradores y ocultos fuera del cliente; capítulo 5 que sigue la producción activa conservando el historial; barrica con varios dueños sin filtrar datos.
- Verificación visual en un esquema descartable (`preview_lib`), con 375 px de ancho: barrica verificada, parcial y pendiente detrás del PIN; sin desborde horizontal; pantallas de administración sin errores de consola.
- `npm test` (todo el proyecto), `tsc --noEmit`, `npm run lint` y `npm run build` pasan.
