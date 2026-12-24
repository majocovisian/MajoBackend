-- Identifica el estado "cancelado" aunque el administrador le cambie el nombre.
ALTER TABLE "base_estado" ADD COLUMN IF NOT EXISTS "clave" VARCHAR(30);

CREATE UNIQUE INDEX IF NOT EXISTS "base_estado_clave_key" ON "base_estado"("clave");

UPDATE "base_estado" SET "clave" = 'cancelado'
WHERE "nombre" = 'CANCELADO'
  AND NOT EXISTS (SELECT 1 FROM "base_estado" WHERE "clave" = 'cancelado');

-- Las hojas diarias filtran por la fecha en que se registró la venta.
CREATE INDEX IF NOT EXISTS "idx_venta_formulario_creado_en" ON "venta_formulario"("creado_en" DESC);
