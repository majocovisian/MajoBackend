CREATE TABLE IF NOT EXISTS "horario_cambio_log" (
    "id" BIGSERIAL NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "id_empleado" BIGINT,
    "id_horario" BIGINT,
    "fecha_afectada" DATE,
    "hora_entrada_anterior" TIME(6),
    "hora_salida_anterior" TIME(6),
    "hora_entrada_nueva" TIME(6),
    "hora_salida_nueva" TIME(6),
    "detalle" TEXT,
    "modificado_por" BIGINT,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "horario_cambio_log_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_horario_cambio_log_empleado_fecha" ON "horario_cambio_log"("id_empleado", "fecha_afectada");
CREATE INDEX IF NOT EXISTS "idx_horario_cambio_log_fecha" ON "horario_cambio_log"("fecha_afectada");
CREATE INDEX IF NOT EXISTS "idx_horario_cambio_log_creado" ON "horario_cambio_log"("creado_en");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_horario_cambio_log_empleado') THEN
    ALTER TABLE "horario_cambio_log" ADD CONSTRAINT "fk_horario_cambio_log_empleado"
      FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_horario_cambio_log_autor') THEN
    ALTER TABLE "horario_cambio_log" ADD CONSTRAINT "fk_horario_cambio_log_autor"
      FOREIGN KEY ("modificado_por") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_horario_cambio_log_horario') THEN
    ALTER TABLE "horario_cambio_log" ADD CONSTRAINT "fk_horario_cambio_log_horario"
      FOREIGN KEY ("id_horario") REFERENCES "horario"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;
END $$;
