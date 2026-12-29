DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "venta_formulario" f JOIN "base_registro" r ON r.id = f.id_registro
    WHERE f.nro_documento IS DISTINCT FROM r.dni
       OR f.nombre_cliente IS DISTINCT FROM r.nombre
       OR f.movil_contacto IS DISTINCT FROM r.numero
  ) THEN
    RAISE EXCEPTION 'Hay ventas cuyos datos de cliente no coinciden entre venta_formulario y base_registro. Revisarlas antes de migrar.';
  END IF;
END $$;

ALTER TABLE "venta_formulario"
  DROP COLUMN "nro_documento",
  DROP COLUMN "nombre_cliente",
  DROP COLUMN "movil_contacto";

ALTER TABLE "venta_plantilla" ADD COLUMN "id_campana" BIGINT;
ALTER TABLE "venta_plantilla" ADD CONSTRAINT "fk_venta_plantilla_campana"
  FOREIGN KEY ("id_campana") REFERENCES "campana"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
CREATE INDEX "idx_venta_plantilla_campana" ON "venta_plantilla"("id_campana");
UPDATE "venta_plantilla" p SET "id_campana" = c.id
  FROM "campana" c WHERE lower(c.nombre) = lower(p.nombre);

ALTER TABLE "asesor_dia_permitido" ALTER COLUMN "otorgado_por" DROP NOT NULL;
ALTER TABLE "asesor_ventas_desde" ALTER COLUMN "otorgado_por" DROP NOT NULL;
UPDATE "asesor_dia_permitido" a SET "otorgado_por" = NULL
  WHERE NOT EXISTS (SELECT 1 FROM "usuario" u WHERE u.id = a.otorgado_por);
UPDATE "asesor_ventas_desde" a SET "otorgado_por" = NULL
  WHERE NOT EXISTS (SELECT 1 FROM "usuario" u WHERE u.id = a.otorgado_por);
ALTER TABLE "asesor_dia_permitido" ADD CONSTRAINT "fk_asesor_dia_permitido_otorgante"
  FOREIGN KEY ("otorgado_por") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "asesor_ventas_desde" ADD CONSTRAINT "fk_asesor_ventas_desde_otorgante"
  FOREIGN KEY ("otorgado_por") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
