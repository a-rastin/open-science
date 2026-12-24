-- Forward-only expansion of two-Degree price history to five Degrees.
-- This forward migration alters the existing price_versions table instead of a
-- new CREATE TABLE, so it appends one expanded publication without rewriting history.
-- Stored Degree codes: clinical_subspecialty_doctorate,
-- clinical_specialty_doctorate, professional_doctorate, phd, masters.
--
-- Legacy two-Degree rows keep their original columns and values. One complete
-- expanded publication is appended under the pointer lock; earlier rows,
-- frozen Quotes, assessed fees, invoices and Payments are never rewritten.

ALTER TABLE price_versions
  ADD COLUMN IF NOT EXISTS subspecialty_base INTEGER,
  ADD COLUMN IF NOT EXISTS phd_base INTEGER,
  ADD COLUMN IF NOT EXISTS masters_base INTEGER,
  ADD COLUMN IF NOT EXISTS subspecialty_enabled BOOLEAN,
  ADD COLUMN IF NOT EXISTS clinical_enabled BOOLEAN,
  ADD COLUMN IF NOT EXISTS professional_enabled BOOLEAN,
  ADD COLUMN IF NOT EXISTS phd_enabled BOOLEAN,
  ADD COLUMN IF NOT EXISTS masters_enabled BOOLEAN;

DO $$
DECLARE
  inconsistent_count INTEGER;
BEGIN
  SELECT count(*) INTO inconsistent_count
  FROM orders
  WHERE total_stars IS NOT NULL
    AND quote_version IS NULL;
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy order quote is not linked to a price version; aborting expansion';
  END IF;

  SELECT count(*) INTO inconsistent_count
  FROM revision_requests
  WHERE fee_required
    AND (fee_stars IS NULL OR fee_version IS NULL);
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy revision fee is not linked to a price version; aborting expansion';
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'price_versions'::regclass
      AND conname = 'price_versions_expanded_shape_check'
  ) THEN
    ALTER TABLE price_versions
      ADD CONSTRAINT price_versions_expanded_shape_check CHECK (
        (
          subspecialty_base IS NULL
          AND phd_base IS NULL
          AND masters_base IS NULL
          AND subspecialty_enabled IS NULL
          AND clinical_enabled IS NULL
          AND professional_enabled IS NULL
          AND phd_enabled IS NULL
          AND masters_enabled IS NULL
        )
        OR
        (
          subspecialty_base IS NOT NULL
          AND phd_base IS NOT NULL
          AND masters_base IS NOT NULL
          AND subspecialty_enabled IS NOT NULL
          AND clinical_enabled IS NOT NULL
          AND professional_enabled IS NOT NULL
          AND phd_enabled IS NOT NULL
          AND masters_enabled IS NOT NULL
          AND subspecialty_base > 0 AND subspecialty_base % 2 = 0
          AND phd_base > 0 AND phd_base % 2 = 0
          AND masters_base > 0 AND masters_base % 2 = 0
        )
      );
  END IF;
END;
$$;

DO $$
DECLARE
  locked_version BIGINT;
  next_version BIGINT;
  pointer_expanded BOOLEAN;
BEGIN
  SELECT version INTO locked_version
  FROM price_current
  WHERE singleton = TRUE
  FOR UPDATE;
  IF locked_version IS NULL THEN
    RAISE EXCEPTION 'Current price pointer is missing; aborting expansion';
  END IF;

  SELECT (
    subspecialty_base IS NOT NULL
    AND phd_base IS NOT NULL
    AND masters_base IS NOT NULL
    AND subspecialty_enabled IS NOT NULL
    AND clinical_enabled IS NOT NULL
    AND professional_enabled IS NOT NULL
    AND phd_enabled IS NOT NULL
    AND masters_enabled IS NOT NULL
  ) INTO pointer_expanded
  FROM price_versions
  WHERE version = locked_version;

  IF pointer_expanded THEN
    RETURN;
  END IF;

  SELECT max(version) + 1 INTO next_version FROM price_versions;

  INSERT INTO price_versions (
    version,
    professional_base, clinical_base,
    subspecialty_base, phd_base, masters_base,
    subspecialty_enabled, clinical_enabled, professional_enabled, phd_enabled, masters_enabled,
    rush_surcharge, revision_fee,
    published_at, manager_chat_id, form_id
  )
  SELECT
    next_version,
    professional_base, clinical_base,
    1000, 800, 700,
    TRUE, TRUE, TRUE, TRUE, TRUE,
    rush_surcharge, revision_fee,
    NOW(), NULL, NULL
  FROM price_versions
  WHERE version = locked_version;

  UPDATE price_current
  SET version = next_version
  WHERE singleton = TRUE;
END;
$$;

DO $$
DECLARE
  pointer_expanded BOOLEAN;
BEGIN
  SELECT (
    subspecialty_base IS NOT NULL
    AND phd_base IS NOT NULL
    AND masters_base IS NOT NULL
    AND subspecialty_enabled IS NOT NULL
    AND clinical_enabled IS NOT NULL
    AND professional_enabled IS NOT NULL
    AND phd_enabled IS NOT NULL
    AND masters_enabled IS NOT NULL
  ) INTO pointer_expanded
  FROM price_versions v
  JOIN price_current c ON c.version = v.version
  WHERE c.singleton = TRUE;
  IF pointer_expanded IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Current price pointer must reference an expanded version; aborting expansion';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION price_versions_require_expanded_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.subspecialty_base IS NULL
     OR NEW.phd_base IS NULL
     OR NEW.masters_base IS NULL
     OR NEW.subspecialty_enabled IS NULL
     OR NEW.clinical_enabled IS NULL
     OR NEW.professional_enabled IS NULL
     OR NEW.phd_enabled IS NULL
     OR NEW.masters_enabled IS NULL THEN
    RAISE EXCEPTION 'new price_versions rows must publish all five Degrees';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS price_versions_require_expanded_insert_trigger ON price_versions;
CREATE TRIGGER price_versions_require_expanded_insert_trigger
  BEFORE INSERT ON price_versions
  FOR EACH ROW EXECUTE FUNCTION price_versions_require_expanded_insert();
