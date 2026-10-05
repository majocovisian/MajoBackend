ALTER TABLE "horario_dias"
  ADD COLUMN IF NOT EXISTS "vigente_desde" DATE NOT NULL DEFAULT '2000-01-01',
  ADD COLUMN IF NOT EXISTS "vigente_hasta" DATE;

DROP INDEX IF EXISTS "unique_horario_dia";
CREATE UNIQUE INDEX IF NOT EXISTS "unique_horario_dia_vigencia"
  ON "horario_dias"("id_horario", "dia_semana", "vigente_desde");

ALTER TABLE "horario_dias" ADD COLUMN IF NOT EXISTS "creado_por" BIGINT;

UPDATE "empleado_horario" eh
SET "id_horario" = ud."id_horario", "actualizado_en" = now()
FROM "usuario_detalle" ud
WHERE ud."id_empleado" = eh."id_empleado"
  AND eh."fecha_fin" IS NULL
  AND ud."id_horario" IS NOT NULL
  AND eh."id_horario" <> ud."id_horario";

INSERT INTO "empleado_horario" ("id_empleado", "id_horario", "fecha_inicio")
SELECT ud."id_empleado", ud."id_horario", CURRENT_DATE
FROM "usuario_detalle" ud
WHERE ud."id_horario" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "empleado_horario" eh
    WHERE eh."id_empleado" = ud."id_empleado" AND eh."fecha_fin" IS NULL
  );
