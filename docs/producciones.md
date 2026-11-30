# Producciones de vino por barrica

La **barrica** es permanente (número, características físicas, dueños, PIN y el enlace NFC/QR
`/wine/[token]`). Cada **vino** (`WineProject`) es una producción independiente hecha en ella, con sus
propios datos, fechas de crianza, operaciones, análisis, fotos, embotellado e historia.

- `WineProject.barrelId` → la barrica donde se hizo ese vino (se conserva para siempre).
- `Barrel.projectId` → el vino **actual** de la barrica. Hay exactamente uno por construcción; solo lo
  mueve `startNewProduction()` (`src/lib/productions.ts`), dentro de una transacción que bloquea la fila
  de la barrica y verifica que el vino actual sigue siendo el que vio el administrador.
- `Barrel.publicToken` → el token del enlace NFC/QR (antes estaba en `WineProject.publicToken`; esa
  columna se conserva y los enlaces viejos siguen resolviendo).
- `WineProject.agingEndDate` → fin de crianza (detiene el contador). El embotellado sigue siendo un
  `BottlingRecord` aparte.
- `WineProject.closingNote` → nota final opcional, **visible para el cliente** en «Mis vinos de la barrica».

## Migración `20261127000000_wine_productions`

No destructiva: solo agrega columnas, un índice, una FK y un índice único, y rellena datos desde filas
existentes. No crea ni borra filas; cada vino existente pasa a ser el vino actual de su barrica. Si
falla algún chequeo de integridad (al final del SQL) la migración entera se revierte.

### Antes de aplicarla en producción (manual)

1. Backup / punto de restauración de Supabase.
2. Conteos de referencia:
   ```sql
   SELECT (SELECT count(*) FROM "WineProject") vinos, (SELECT count(*) FROM "Barrel") barricas,
          (SELECT count(*) FROM "Operation") operaciones, (SELECT count(*) FROM "MediaItem") fotos,
          (SELECT count(*) FROM "BottlingRecord") embotellados;
   SELECT "projectId", count(*) FROM "Barrel" GROUP BY 1 HAVING count(*) > 1; -- vinos con varias barricas
   ```
3. `npm run db:migrate` (aplica `prisma migrate deploy` con `DIRECT_URL`).
4. Después: repetir los conteos (deben ser idénticos) y verificar
   ```sql
   SELECT count(*) FROM "Barrel" b JOIN "WineProject" p ON p.id = b."projectId" WHERE p."barrelId" IS NULL; -- 0
   SELECT count(*) FROM "WineProject" p JOIN "Barrel" b ON b.id = p."barrelId"
     WHERE b."projectId" = p.id AND b."publicToken" <> p."publicToken";                             -- 0
   ```
5. Abrir un enlace NFC real y confirmar que muestra el mismo vino que antes.

Un vino con varias barricas queda vinculado a la primera (la que siempre mostró la página pública); las
otras barricas reciben un token nuevo — nunca fue impreso porque la página pública no las mostraba.

### Rollback

- **Solo código** (recomendado): volver a desplegar la versión anterior. Las columnas nuevas son
  opcionales para el código viejo… salvo `Barrel.publicToken` (NOT NULL, sin default en la base): el
  código viejo no podría crear barricas nuevas. Si hace falta crear barricas con el código viejo,
  ejecutar `ALTER TABLE "Barrel" ALTER COLUMN "publicToken" DROP NOT NULL;`.
- **Atención:** si ya se inició alguna producción nueva, el código viejo resolvería el enlace NFC por
  el token del vino ORIGINAL y mostraría ese vino, no el actual. En ese caso no conviene revertir:
  corregir hacia adelante.
- **Esquema** (solo si todavía no se inició ninguna producción nueva):
  ```sql
  ALTER TABLE "WineProject" DROP CONSTRAINT "WineProject_barrelId_fkey";
  DROP INDEX "WineProject_barrelId_idx"; DROP INDEX "Barrel_publicToken_key";
  ALTER TABLE "WineProject" DROP COLUMN "barrelId", DROP COLUMN "agingEndDate", DROP COLUMN "closingNote";
  ALTER TABLE "Barrel" DROP COLUMN "publicToken";
  DELETE FROM "_prisma_migrations" WHERE migration_name = '20261127000000_wine_productions';
  ```

## Permisos

- «Iniciar nueva producción»: solo Dirección (`owner_admin`), validado en el servidor.
- Editar datos de un vino (actual o anterior), registrar fin de crianza, embotellado y operaciones:
  personal de la bodega (igual que antes).
- Clientes: solo lectura, siempre a través del PIN de **su** barrica. El historial se consulta en el
  servidor filtrado por esa barrica; no hay identificadores de producción en URLs públicas.
