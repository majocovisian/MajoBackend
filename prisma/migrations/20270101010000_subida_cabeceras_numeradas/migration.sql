UPDATE "venta_plantilla"
SET "columnas" = (
  SELECT jsonb_agg(
    CASE
      WHEN c->>'etapa' LIKE 'Phone %' AND c->>'nombre' NOT LIKE '% ' || split_part(c->>'etapa', ' ', 2)
      THEN jsonb_set(c, '{nombre}', to_jsonb((c->>'nombre') || ' ' || split_part(c->>'etapa', ' ', 2)))
      ELSE c
    END
    ORDER BY orden)
  FROM jsonb_array_elements("columnas") WITH ORDINALITY AS t(c, orden)
)
WHERE "tipo" = 'subida';
