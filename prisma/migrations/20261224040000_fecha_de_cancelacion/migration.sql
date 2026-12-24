-- Día en que se canceló la venta: decide en qué hoja de Canceladas aparece.
ALTER TABLE "base_registro" ADD COLUMN IF NOT EXISTS "cancelado_en" TIMESTAMP(6);

CREATE INDEX IF NOT EXISTS "idx_base_registro_cancelado_en" ON "base_registro"("cancelado_en" DESC);

-- Las ya canceladas toman la fecha del historial de comentarios; si no hay, la de su última actualización.
UPDATE "base_registro" r
SET "cancelado_en" = COALESCE(
  (SELECT MAX(c."creado_en") FROM "base_comentario" c
   WHERE c."id_registro" = r."id" AND c."texto" LIKE 'Estado: % → ' || e."nombre"),
  r."actualizado_en", r."asignado_en")
FROM "base_estado" e
WHERE e."id" = r."id_estado" AND e."clave" = 'cancelado' AND r."cancelado_en" IS NULL;
