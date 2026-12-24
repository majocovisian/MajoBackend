-- Historial de comentarios y cambios de estado de las tablas de ventas.
CREATE TABLE IF NOT EXISTS "venta_tabla_historial" (
    "id" BIGSERIAL NOT NULL,
    "id_fila" BIGINT NOT NULL,
    "id_usuario" BIGINT,
    "columna" VARCHAR(40) NOT NULL,
    "texto" TEXT NOT NULL,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_tabla_historial_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_venta_tabla_historial_fila" FOREIGN KEY ("id_fila") REFERENCES "venta_tabla_fila"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT "fk_venta_tabla_historial_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "idx_venta_tabla_historial_fila" ON "venta_tabla_historial"("id_fila", "creado_en" DESC);

-- Los comentarios ya escritos pasan al historial sin autor, porque no se sabe quién los puso.
INSERT INTO "venta_tabla_historial" ("id_fila", "columna", "texto", "creado_en")
SELECT f."id", c->>'id', f."datos"->>(c->>'id'), f."actualizado_en"
FROM "venta_tabla_fila" f
JOIN "venta_tabla" t ON t."id" = f."id_tabla"
CROSS JOIN LATERAL jsonb_array_elements(t."columnas") AS c
WHERE c->>'tipo' = 'comentario' AND COALESCE(f."datos"->>(c->>'id'), '') <> ''
  AND NOT EXISTS (SELECT 1 FROM "venta_tabla_historial" h WHERE h."id_fila" = f."id");
