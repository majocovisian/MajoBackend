CREATE TABLE IF NOT EXISTS "asesor_dia_permitido" (
    "id_asesor" BIGINT NOT NULL,
    "fecha" DATE NOT NULL,
    "otorgado_por" BIGINT NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pk_asesor_dia_permitido" PRIMARY KEY ("id_asesor", "fecha"),
    CONSTRAINT "fk_asesor_dia_permitido_asesor" FOREIGN KEY ("id_asesor") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);
