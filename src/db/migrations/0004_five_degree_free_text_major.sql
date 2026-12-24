-- Forward-only expansion of Orders for five Degrees and free-text Major.
-- This alters the existing orders table instead of a new CREATE TABLE, so legacy
-- values remain intact until the interruption-conversion migration runs.

DO $$
DECLARE
  constraint_row record;
BEGIN
  FOR constraint_row IN
    SELECT conname, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE conrelid = 'orders'::regclass AND contype = 'c'
  LOOP
    IF constraint_row.definition LIKE '%professional_doctorate%'
       OR constraint_row.definition LIKE '%clinical_specialty_doctorate%'
       OR constraint_row.definition LIKE '%major IS NULL OR major IN%'
       OR constraint_row.definition LIKE '%general_surgery%'
    THEN
      EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', constraint_row.conname);
    END IF;
  END LOOP;
END;
$$;

ALTER TABLE orders
  ADD CONSTRAINT orders_degree_five_degrees_check CHECK (
    degree IS NULL OR degree IN (
      'clinical_subspecialty_doctorate',
      'clinical_specialty_doctorate',
      'professional_doctorate',
      'phd',
      'masters'
    )
  ),
  ADD CONSTRAINT orders_major_free_text_check CHECK (
    major IS NULL OR (
      major = btrim(major)
      AND char_length(major) BETWEEN 1 AND 200
    )
  );
