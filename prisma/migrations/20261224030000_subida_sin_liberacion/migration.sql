-- La columna Liberación queda fuera de Subida por ahora.
UPDATE "venta_tabla"
SET "columnas" = (
  SELECT jsonb_agg(c ORDER BY orden)
  FROM jsonb_array_elements("columnas") WITH ORDINALITY AS t(c, orden)
  WHERE c->>'id' <> 'liberacion'
)
WHERE "tipo" = 'subida';
