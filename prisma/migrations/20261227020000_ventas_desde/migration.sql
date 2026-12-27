CREATE TABLE IF NOT EXISTS "asesor_ventas_desde" (
    "id_asesor" BIGINT NOT NULL,
    "desde" DATE NOT NULL,
    "otorgado_por" BIGINT NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pk_asesor_ventas_desde" PRIMARY KEY ("id_asesor"),
    CONSTRAINT "fk_asesor_ventas_desde_asesor" FOREIGN KEY ("id_asesor") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);
