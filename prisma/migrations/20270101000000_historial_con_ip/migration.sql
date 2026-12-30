ALTER TABLE "venta_tabla_historial" ADD COLUMN "ip" VARCHAR(45);

CREATE TABLE "base_historial" (
    "id" BIGSERIAL NOT NULL,
    "id_registro" BIGINT NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "campo" VARCHAR(40) NOT NULL,
    "texto" TEXT NOT NULL,
    "ip" VARCHAR(45),
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "base_historial_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_base_historial_registro" FOREIGN KEY ("id_registro") REFERENCES "base_registro"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT "fk_base_historial_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX "idx_base_historial_registro" ON "base_historial"("id_registro", "creado_en" DESC);
