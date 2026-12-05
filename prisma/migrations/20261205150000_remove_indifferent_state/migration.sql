-- Remove o estado INDIFFERENT: marcações existentes viram DONE (checked)
-- e allowedStates não vazios trocam INDIFFERENT por DONE (sem duplicar)
-- na ordem canônica com CANCELLED por último.

UPDATE "Completion"
SET "status" = 'DONE'
WHERE "status" = 'INDIFFERENT';

UPDATE "Task"
SET "allowedStates" = (
  SELECT COALESCE(array_agg(s ORDER BY idx), ARRAY[]::text[])
  FROM (
    SELECT DISTINCT ON (mapped)
      mapped AS s,
      CASE mapped
        WHEN 'DONE' THEN 1
        WHEN 'HAPPY' THEN 2
        WHEN 'SAD' THEN 3
        WHEN 'BOMB' THEN 4
        WHEN 'CANCELLED' THEN 5
        ELSE 6
      END AS idx
    FROM unnest("allowedStates") AS raw(v)
    CROSS JOIN LATERAL (
      SELECT CASE WHEN v = 'INDIFFERENT' THEN 'DONE' ELSE v END AS mapped
    ) m
    ORDER BY mapped, idx
  ) sub
)
WHERE array_length("allowedStates", 1) > 0;
