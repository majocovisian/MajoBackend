CREATE TABLE "venta_plantilla" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'personalizada',
    "columnas" JSONB NOT NULL DEFAULT '[]',
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_plantilla_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_venta_plantilla_color" CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT "chk_venta_plantilla_tipo" CHECK ("tipo" IN ('vodafone', 'subida', 'personalizada'))
);

INSERT INTO "venta_plantilla" ("id", "nombre", "color", "tipo", "columnas", "orden", "activo", "creado_en", "actualizado_en")
SELECT "id", "nombre", "color", "tipo", "columnas", "orden", "activo", "creado_en", "actualizado_en" FROM "venta_tabla";
SELECT setval(pg_get_serial_sequence('venta_plantilla', 'id'), COALESCE((SELECT MAX("id") FROM "venta_plantilla"), 1));

ALTER TABLE "venta_tabla" ADD COLUMN "id_plantilla" BIGINT, ADD COLUMN "id_responsable" BIGINT;
UPDATE "venta_tabla" SET "id_plantilla" = "id";
ALTER TABLE "venta_tabla" ALTER COLUMN "id_plantilla" SET NOT NULL;
ALTER TABLE "venta_tabla" DROP CONSTRAINT IF EXISTS "chk_venta_tabla_color", DROP CONSTRAINT IF EXISTS "chk_venta_tabla_tipo";
ALTER TABLE "venta_tabla" DROP COLUMN "color", DROP COLUMN "tipo", DROP COLUMN "columnas", DROP COLUMN "orden";
ALTER TABLE "venta_tabla"
    ADD CONSTRAINT "fk_venta_tabla_plantilla" FOREIGN KEY ("id_plantilla") REFERENCES "venta_plantilla"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    ADD CONSTRAINT "fk_venta_tabla_responsable" FOREIGN KEY ("id_responsable") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
CREATE INDEX "idx_venta_tabla_plantilla" ON "venta_tabla"("id_plantilla");
CREATE INDEX "idx_venta_tabla_responsable" ON "venta_tabla"("id_responsable");

ALTER TABLE "venta_tabla_permiso" ADD COLUMN "seccion" VARCHAR(12) NOT NULL DEFAULT 'general';
ALTER TABLE "venta_tabla_permiso" DROP CONSTRAINT "venta_tabla_permiso_pkey";
ALTER TABLE "venta_tabla_permiso"
    ADD CONSTRAINT "venta_tabla_permiso_pkey" PRIMARY KEY ("id_tabla", "id_usuario", "seccion"),
    ADD CONSTRAINT "chk_venta_tabla_permiso_seccion" CHECK ("seccion" IN ('general', 'base', 'canceladas'));

-- Una tabla Vodafone por cada asesor que ya tiene clientes, para que nadie pierda su base.
INSERT INTO "venta_tabla" ("nombre", "id_plantilla", "id_responsable")
SELECT LEFT('Vodafone - ' || COALESCE(NULLIF(TRIM(d."nombres" || ' ' || d."apellidos"), ''), u."usuario"), 60), p."id", u."id"
FROM "venta_plantilla" p
JOIN "usuario" u ON u."id" IN (SELECT DISTINCT "id_asesor" FROM "base_registro")
LEFT JOIN "usuario_detalle" d ON d."id_empleado" = u."id"
WHERE p."tipo" = 'vodafone';

INSERT INTO "venta_tabla_permiso" ("id_tabla", "id_usuario", "seccion", "nivel")
SELECT t."id", t."id_responsable", s."seccion", a."nivel"
FROM "venta_tabla" t
JOIN "venta_plantilla" p ON p."id" = t."id_plantilla" AND p."tipo" = 'vodafone'
JOIN "venta_tabla_permiso" a ON a."id_tabla" = p."id" AND a."id_usuario" = t."id_responsable"
CROSS JOIN (VALUES ('base'), ('canceladas')) AS s("seccion");

DELETE FROM "venta_tabla" t USING "venta_plantilla" p
WHERE p."id" = t."id_plantilla" AND p."tipo" = 'vodafone' AND t."id_responsable" IS NULL;

CREATE TABLE "venta_seguimiento" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_seguimiento_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "venta_seguimiento_nombre_key" ON "venta_seguimiento"("nombre");

INSERT INTO "venta_seguimiento" ("id", "nombre", "color", "orden")
SELECT n, 'SEGUIMIENTO DÍA ' || n, (ARRAY['#38BDF8','#818CF8','#C084FC','#F472B6','#FB923C','#FACC15','#F87171'])[n], n
FROM generate_series(1, 7) AS n;
SELECT setval(pg_get_serial_sequence('venta_seguimiento', 'id'), 7);

ALTER TABLE "venta_formulario" ADD COLUMN "id_seguimiento" BIGINT;
UPDATE "venta_formulario" SET "id_seguimiento" = "seguimiento" WHERE "seguimiento" BETWEEN 1 AND 7;
ALTER TABLE "venta_formulario" DROP COLUMN "seguimiento";
ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_seguimiento" FOREIGN KEY ("id_seguimiento") REFERENCES "venta_seguimiento"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
CREATE INDEX "idx_venta_formulario_seguimiento" ON "venta_formulario"("id_seguimiento");
