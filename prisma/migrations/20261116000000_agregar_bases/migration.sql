CREATE TABLE IF NOT EXISTS "base_estado" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_estado_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_base_estado_color" CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE IF NOT EXISTS "base_registro" (
    "id" BIGSERIAL NOT NULL,
    "dni" VARCHAR(20),
    "nombre" VARCHAR(200),
    "numero" VARCHAR(20) NOT NULL,
    "fibra" VARCHAR(50),
    "operador" VARCHAR(100),
    "fecha_planificacion" TIMESTAMP(6),
    "fecha_texto" VARCHAR(200),
    "id_estado" BIGINT,
    "observaciones" TEXT,
    "id_asesor" BIGINT NOT NULL,
    "asignado_por" BIGINT NOT NULL,
    "asignado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nombre_archivo" VARCHAR(255),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_registro_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_base_registro_numero" CHECK ("numero" ~ '^[0-9]+$')
);

CREATE UNIQUE INDEX IF NOT EXISTS "base_estado_nombre_key" ON "base_estado"("nombre");

CREATE INDEX IF NOT EXISTS "idx_base_estado_activo_orden" ON "base_estado"("activo", "orden");

CREATE UNIQUE INDEX IF NOT EXISTS "uq_base_registro_numero" ON "base_registro"("numero");

CREATE INDEX IF NOT EXISTS "idx_base_registro_asesor" ON "base_registro"("id_asesor", "asignado_en" DESC);

CREATE INDEX IF NOT EXISTS "idx_base_registro_estado" ON "base_registro"("id_estado");

CREATE INDEX IF NOT EXISTS "idx_base_registro_dni" ON "base_registro"("dni");

CREATE INDEX IF NOT EXISTS "idx_base_registro_asignado_en" ON "base_registro"("asignado_en" DESC);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_base_registro_estado') THEN
        ALTER TABLE "base_registro" ADD CONSTRAINT "fk_base_registro_estado" FOREIGN KEY ("id_estado") REFERENCES "base_estado"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_base_registro_asesor') THEN
        ALTER TABLE "base_registro" ADD CONSTRAINT "fk_base_registro_asesor" FOREIGN KEY ("id_asesor") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_base_registro_asignador') THEN
        ALTER TABLE "base_registro" ADD CONSTRAINT "fk_base_registro_asignador" FOREIGN KEY ("asignado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
END $$;

INSERT INTO "base_estado" ("nombre", "color", "orden") VALUES
    ('CANCELADO', '#22C55E', 1),
    ('INSTALADO', '#EF4444', 2),
    ('AGENDADO ES', '#38BDF8', 3),
    ('ESTAFADO O TIMO', '#A78BFA', 4),
    ('NO QUIERE ND', '#F59E0B', 5),
    ('TIENE COMERCIAL', '#EF4444', 6),
    ('NO INGRESA LA LLAMADA', '#F472B6', 7),
    ('TIMBRA PERO NO CONTESTA', '#FDE047', 8)
ON CONFLICT ("nombre") DO NOTHING;
