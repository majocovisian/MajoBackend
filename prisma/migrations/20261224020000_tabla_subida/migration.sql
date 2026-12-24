-- Tabla fija "Subida": un registro inicial y dos fases de llamada (Phone 1 y Phone 2).
-- Para agregar una fase basta con ampliar generate_series.
ALTER TABLE "venta_tabla" DROP CONSTRAINT IF EXISTS "chk_venta_tabla_tipo";
ALTER TABLE "venta_tabla" ADD CONSTRAINT "chk_venta_tabla_tipo" CHECK ("tipo" IN ('vodafone', 'subida', 'personalizada'));

INSERT INTO "venta_tabla" ("nombre", "color", "tipo", "columnas")
SELECT 'Subida', '#351C75', 'subida',
  '[
    {"id": "liberacion", "nombre": "Liberación", "tipo": "texto", "etapa": "Liberación"},
    {"id": "cliente", "nombre": "Datos cliente", "tipo": "texto", "etapa": "Registro", "obligatoria": true},
    {"id": "movil", "nombre": "Móvil", "tipo": "texto", "etapa": "Registro", "obligatoria": true},
    {"id": "campana", "nombre": "Campaña", "tipo": "opciones", "etapa": "Registro", "obligatoria": true,
     "opciones": [{"nombre": "Subida"}, {"nombre": "Slaming"}]},
    {"id": "compania", "nombre": "Compañía", "tipo": "texto", "etapa": "Registro"},
    {"id": "informacion", "nombre": "Información adicional", "tipo": "comentario", "etapa": "Registro"}
  ]'::jsonb || (
    SELECT jsonb_agg(c.columna || jsonb_build_object('etapa', 'Phone ' || n) ORDER BY n, c.orden)
    FROM generate_series(1, 2) AS n
    CROSS JOIN LATERAL (VALUES
      (1, jsonb_build_object('id', 'phone_' || n, 'nombre', 'Phone ' || n, 'tipo', 'usuario', 'obligatoria', true)),
      (2, jsonb_build_object('id', 'oferta_' || n, 'nombre', 'Compañía ofertada', 'tipo', 'opciones', 'opciones', '[
        {"nombre": "Masmovil"}, {"nombre": "Yoigo"}, {"nombre": "Orange"}, {"nombre": "Movistar"},
        {"nombre": "Vodafone"}, {"nombre": "Lowi"}, {"nombre": "Jazztel"}
      ]'::jsonb)),
      (3, jsonb_build_object('id', 'estado_' || n, 'nombre', 'Estado', 'tipo', 'estado', 'obligatoria', true, 'opciones', '[
        {"nombre": "Sabe timo", "color": "#FF0000"},
        {"nombre": "Ilocalizable", "color": "#FFFF00"},
        {"nombre": "No desea nada", "color": "#94A3B8"},
        {"nombre": "Presión", "color": "#F472B6"},
        {"nombre": "Contrata", "color": "#4A86E8"},
        {"nombre": "Sin cobertura", "color": "#A16207"},
        {"nombre": "Mucha permanencia", "color": "#8B5CF6"},
        {"nombre": "Llamando", "color": "#86EFAC"},
        {"nombre": "Finalizado", "color": "#00FFFF"},
        {"nombre": "Volver a botar", "color": "#C2410C"},
        {"nombre": "Volveremos a llamar", "color": "#FF6D01"},
        {"nombre": "Sin respuesta del asesor", "color": "#CBD5E1"},
        {"nombre": "Esperando info del asesor", "color": "#FCD9A8"},
        {"nombre": "Ocupado", "color": "#C4B5FD"},
        {"nombre": "Ofrecer Lowi", "color": "#0F766E"}
      ]'::jsonb)),
      (4, jsonb_build_object('id', 'observacion_' || n, 'nombre', 'Observación', 'tipo', 'comentario'))
    ) AS c(orden, columna)
  )
WHERE NOT EXISTS (SELECT 1 FROM "venta_tabla" WHERE "tipo" = 'subida');
