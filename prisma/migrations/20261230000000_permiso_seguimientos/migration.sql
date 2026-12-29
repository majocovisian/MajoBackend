ALTER TABLE "venta_tabla_permiso" ADD COLUMN "seguimientos" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "usuario" ADD COLUMN "vendedor_vodafone_seguimientos" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
