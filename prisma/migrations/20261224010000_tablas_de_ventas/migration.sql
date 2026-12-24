-- Plantillas de tablas de la vista Ventas. Las columnas se guardan en JSON:
-- crear una plantilla no crea tablas físicas.
CREATE TABLE IF NOT EXISTS "venta_tabla" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'personalizada',
    "columnas" JSONB NOT NULL DEFAULT '[]',
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_tabla_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_venta_tabla_color" CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT "chk_venta_tabla_tipo" CHECK ("tipo" IN ('vodafone', 'personalizada'))
);

CREATE TABLE IF NOT EXISTS "venta_tabla_fila" (
    "id" BIGSERIAL NOT NULL,
    "id_tabla" BIGINT NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "datos" JSONB NOT NULL DEFAULT '{}',
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_tabla_fila_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_venta_tabla_fila_tabla" FOREIGN KEY ("id_tabla") REFERENCES "venta_tabla"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_venta_tabla_fila_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "idx_venta_tabla_fila_tabla" ON "venta_tabla_fila"("id_tabla", "creado_en" DESC);
CREATE INDEX IF NOT EXISTS "idx_venta_tabla_fila_usuario" ON "venta_tabla_fila"("id_usuario");

CREATE TABLE IF NOT EXISTS "venta_tabla_permiso" (
    "id_tabla" BIGINT NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "nivel" VARCHAR(10) NOT NULL,
    "actualizado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_tabla_permiso_pkey" PRIMARY KEY ("id_tabla", "id_usuario"),
    CONSTRAINT "chk_venta_tabla_permiso_nivel" CHECK ("nivel" IN ('ninguno', 'ver', 'editar')),
    CONSTRAINT "fk_venta_tabla_permiso_tabla" FOREIGN KEY ("id_tabla") REFERENCES "venta_tabla"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT "fk_venta_tabla_permiso_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "idx_venta_tabla_permiso_usuario" ON "venta_tabla_permiso"("id_usuario");

INSERT INTO "venta_tabla" ("nombre", "color", "tipo")
SELECT 'Vodafone', '#E60000', 'vodafone'
WHERE NOT EXISTS (SELECT 1 FROM "venta_tabla" WHERE "tipo" = 'vodafone');
