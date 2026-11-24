CREATE TABLE IF NOT EXISTS "base_comentario" (
    "id" BIGSERIAL NOT NULL,
    "id_registro" BIGINT NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "texto" TEXT NOT NULL,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_comentario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_base_comentario_texto" CHECK (length(btrim("texto")) BETWEEN 1 AND 2000)
);

CREATE INDEX IF NOT EXISTS "idx_base_comentario_registro" ON "base_comentario"("id_registro", "creado_en" DESC);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_base_comentario_registro') THEN
        ALTER TABLE "base_comentario" ADD CONSTRAINT "fk_base_comentario_registro" FOREIGN KEY ("id_registro") REFERENCES "base_registro"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_base_comentario_usuario') THEN
        ALTER TABLE "base_comentario" ADD CONSTRAINT "fk_base_comentario_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'base_registro' AND column_name = 'observaciones'
    ) THEN
        INSERT INTO "base_comentario" ("id_registro", "id_usuario", "texto", "creado_en")
        SELECT "id", "asignado_por", left(btrim("observaciones"), 2000), "asignado_en"
        FROM "base_registro"
        WHERE "observaciones" IS NOT NULL AND btrim("observaciones") <> '';
        ALTER TABLE "base_registro" DROP COLUMN "observaciones";
    END IF;
END $$;
