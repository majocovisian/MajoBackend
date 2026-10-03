-- =============================================================================
--  Reforma de horarios (versionado por fecha) - MIGRACIÓN ÚNICA
-- =============================================================================
--  Cambios:
--   1) horario_dias: columnas vigente_desde, vigente_hasta y creado_por, e índice
--      único que permite varias versiones del mismo día.
--   2) empleado_horario: se sincroniza con el horario del perfil del empleado.
--
--  No borra ni modifica datos de asistencia. Es segura de ejecutar más de una vez.
-- =============================================================================

-- 1) Versionado de los días de un horario por fecha de vigencia.
--    Editar un horario ya no reescribe el pasado: se crea una versión nueva con
--    `vigente_desde` y la anterior se cierra con `vigente_hasta`.
--    Las filas existentes quedan vigentes desde siempre y sin fecha de fin.
ALTER TABLE "horario_dias"
  ADD COLUMN IF NOT EXISTS "vigente_desde" DATE NOT NULL DEFAULT '2000-01-01',
  ADD COLUMN IF NOT EXISTS "vigente_hasta" DATE;

DROP INDEX IF EXISTS "unique_horario_dia";
CREATE UNIQUE INDEX IF NOT EXISTS "unique_horario_dia_vigencia"
  ON "horario_dias"("id_horario", "dia_semana", "vigente_desde");

-- 2) Auditoría: quién creó cada versión de los días de un horario.
ALTER TABLE "horario_dias" ADD COLUMN IF NOT EXISTS "creado_por" BIGINT;

-- 3) Sincroniza el historial de asignaciones (empleado_horario) con el horario
--    del perfil (usuario_detalle.id_horario), que hasta ahora era el que
--    realmente se usaba para evaluar. Se corrige en su lugar para no alterar lo
--    que ya se venía mostrando.

-- 3a) Período abierto que difiere del perfil: se alinea con el perfil.
UPDATE "empleado_horario" eh
SET "id_horario" = ud."id_horario", "actualizado_en" = now()
FROM "usuario_detalle" ud
WHERE ud."id_empleado" = eh."id_empleado"
  AND eh."fecha_fin" IS NULL
  AND ud."id_horario" IS NOT NULL
  AND eh."id_horario" <> ud."id_horario";

-- 3b) Empleados con horario en el perfil y sin período abierto: se crea desde hoy.
INSERT INTO "empleado_horario" ("id_empleado", "id_horario", "fecha_inicio")
SELECT ud."id_empleado", ud."id_horario", CURRENT_DATE
FROM "usuario_detalle" ud
WHERE ud."id_horario" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "empleado_horario" eh
    WHERE eh."id_empleado" = ud."id_empleado" AND eh."fecha_fin" IS NULL
  );
