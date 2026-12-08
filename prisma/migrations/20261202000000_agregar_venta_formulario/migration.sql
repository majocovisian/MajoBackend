CREATE TABLE IF NOT EXISTS "venta_tipo_cliente" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_tipo_cliente_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "venta_tipo_cliente_nombre_key" ON "venta_tipo_cliente"("nombre");

CREATE TABLE IF NOT EXISTS "venta_tipo_documento" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_tipo_documento_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "venta_tipo_documento_nombre_key" ON "venta_tipo_documento"("nombre");

CREATE TABLE IF NOT EXISTS "venta_entidad_bancaria" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_entidad_bancaria_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "venta_entidad_bancaria_nombre_key" ON "venta_entidad_bancaria"("nombre");

CREATE TABLE IF NOT EXISTS "venta_provincia" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_provincia_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "venta_provincia_nombre_key" ON "venta_provincia"("nombre");

INSERT INTO "venta_tipo_cliente" ("nombre") VALUES
    ('AUTÓNOMO'),
    ('PARTICULAR'),
    ('EMPRESA')
ON CONFLICT ("nombre") DO NOTHING;
INSERT INTO "venta_tipo_documento" ("nombre") VALUES
    ('NIF'),
    ('NIE'),
    ('CIF')
ON CONFLICT ("nombre") DO NOTHING;
INSERT INTO "venta_entidad_bancaria" ("nombre") VALUES
    ('SANTANDER'),
    ('BBVA'),
    ('CAIXABANK'),
    ('BANCO SABADELL'),
    ('BANKINTER'),
    ('UNICAJA BANCO'),
    ('IBERCAJA'),
    ('ABANCA'),
    ('KUTXABANK'),
    ('ING'),
    ('OPENBANK'),
    ('EVO BANCO'),
    ('CAJAMAR'),
    ('CAJA RURAL'),
    ('BANCO POPULAR'),
    ('LIBERBANK'),
    ('TARGOBANK'),
    ('BANCA MARCH'),
    ('DEUTSCHE BANK'),
    ('ARQUIA BANCA'),
    ('CAJASUR'),
    ('LABORAL KUTXA'),
    ('TRIODOS BANK'),
    ('REVOLUT'),
    ('N26')
ON CONFLICT ("nombre") DO NOTHING;
INSERT INTO "venta_provincia" ("nombre") VALUES
    ('A CORUÑA'),
    ('ÁLAVA'),
    ('ALBACETE'),
    ('ALICANTE'),
    ('ALMERÍA'),
    ('ASTURIAS'),
    ('ÁVILA'),
    ('BADAJOZ'),
    ('BARCELONA'),
    ('BURGOS'),
    ('CÁCERES'),
    ('CÁDIZ'),
    ('CANTABRIA'),
    ('CASTELLÓN'),
    ('CEUTA'),
    ('CIUDAD REAL'),
    ('CÓRDOBA'),
    ('CUENCA'),
    ('GIRONA'),
    ('GRANADA'),
    ('GUADALAJARA'),
    ('GUIPÚZCOA'),
    ('HUELVA'),
    ('HUESCA'),
    ('ISLAS BALEARES'),
    ('JAÉN'),
    ('LA RIOJA'),
    ('LAS PALMAS'),
    ('LEÓN'),
    ('LLEIDA'),
    ('LUGO'),
    ('MADRID'),
    ('MÁLAGA'),
    ('MELILLA'),
    ('MURCIA'),
    ('NAVARRA'),
    ('OURENSE'),
    ('PALENCIA'),
    ('PONTEVEDRA'),
    ('SALAMANCA'),
    ('SANTA CRUZ DE TENERIFE'),
    ('SEGOVIA'),
    ('SEVILLA'),
    ('SORIA'),
    ('TARRAGONA'),
    ('TERUEL'),
    ('TOLEDO'),
    ('VALENCIA'),
    ('VALLADOLID'),
    ('VIZCAYA'),
    ('ZAMORA'),
    ('ZARAGOZA')
ON CONFLICT ("nombre") DO NOTHING;

CREATE TABLE IF NOT EXISTS "venta_formulario" (
    "id" BIGSERIAL NOT NULL,
    "id_registro" BIGINT NOT NULL,
    "id_supervisor" BIGINT NOT NULL,
    "id_agente" BIGINT NOT NULL,
    "nombre_comercial" VARCHAR(250) NOT NULL,
    "codigo_asesor" VARCHAR(50) NOT NULL,
    "fecha_recupero" DATE NOT NULL,
    "id_tipo_cliente" BIGINT NOT NULL,
    "id_tipo_documento" BIGINT NOT NULL,
    "nro_documento" VARCHAR(20) NOT NULL,
    "nombre_cliente" VARCHAR(200) NOT NULL,
    "fecha_nacimiento" DATE NOT NULL,
    "email" VARCHAR(150),
    "movil_contacto" VARCHAR(9) NOT NULL,
    "id_entidad_bancaria" BIGINT,
    "cuenta" VARCHAR(34),
    "direccion" VARCHAR(500) NOT NULL,
    "id_provincia" BIGINT NOT NULL,
    "localidad" VARCHAR(150) NOT NULL,
    "movil_contacto_2" VARCHAR(9),
    "cambio_titularidad_nombre" VARCHAR(200),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "venta_formulario_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "venta_formulario_id_registro_key" ON "venta_formulario"("id_registro");
CREATE INDEX IF NOT EXISTS "idx_venta_formulario_supervisor" ON "venta_formulario"("id_supervisor");
CREATE INDEX IF NOT EXISTS "idx_venta_formulario_agente" ON "venta_formulario"("id_agente");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_registro') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_registro" FOREIGN KEY ("id_registro") REFERENCES "base_registro"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_supervisor') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_supervisor" FOREIGN KEY ("id_supervisor") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_agente') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_agente" FOREIGN KEY ("id_agente") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_tipo_cliente') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_tipo_cliente" FOREIGN KEY ("id_tipo_cliente") REFERENCES "venta_tipo_cliente"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_tipo_documento') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_tipo_documento" FOREIGN KEY ("id_tipo_documento") REFERENCES "venta_tipo_documento"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_entidad_bancaria') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_entidad_bancaria" FOREIGN KEY ("id_entidad_bancaria") REFERENCES "venta_entidad_bancaria"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_venta_formulario_provincia') THEN
        ALTER TABLE "venta_formulario" ADD CONSTRAINT "fk_venta_formulario_provincia" FOREIGN KEY ("id_provincia") REFERENCES "venta_provincia"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
    END IF;
END $$;
