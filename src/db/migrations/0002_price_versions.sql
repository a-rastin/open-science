-- Price versions, frozen quotes and revision-fee versions.
-- Forward-only upgrade: validate legacy obligations before linking them to version 1.

CREATE TABLE price_versions (
  version BIGINT PRIMARY KEY CHECK (version > 0),
  professional_base INTEGER NOT NULL CHECK (professional_base > 0 AND professional_base % 2 = 0),
  clinical_base INTEGER NOT NULL CHECK (clinical_base > 0 AND clinical_base % 2 = 0),
  rush_surcharge INTEGER NOT NULL CHECK (rush_surcharge >= 0 AND rush_surcharge % 2 = 0),
  revision_fee INTEGER NOT NULL CHECK (revision_fee > 0),
  published_at TIMESTAMPTZ NOT NULL,
  manager_chat_id TEXT,
  form_id UUID,
  CONSTRAINT price_versions_form_id_unique UNIQUE (form_id),
  CONSTRAINT price_versions_actor_form_check CHECK (
    (version = 1 AND manager_chat_id IS NULL AND form_id IS NULL)
    OR (version <> 1 AND manager_chat_id IS NOT NULL AND form_id IS NOT NULL)
  )
);

CREATE TABLE price_current (
  singleton BOOLEAN PRIMARY KEY CHECK (singleton),
  version BIGINT NOT NULL REFERENCES price_versions(version)
);

INSERT INTO price_versions (
  version, professional_base, clinical_base, rush_surcharge, revision_fee,
  published_at, manager_chat_id, form_id
) VALUES (
  1, 800, 1000, 150, 100, TIMESTAMPTZ '2026-01-15 10:00:00+00', NULL, NULL
);

INSERT INTO price_current (singleton, version) VALUES (TRUE, 1);

CREATE FUNCTION price_versions_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'price_versions is append-only';
END;
$$;
CREATE TRIGGER price_versions_append_only_trigger
  BEFORE UPDATE OR DELETE ON price_versions
  FOR EACH ROW EXECUTE FUNCTION price_versions_append_only();

CREATE FUNCTION price_current_fixed_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'price_current row cannot be inserted or deleted';
END;
$$;
CREATE TRIGGER price_current_fixed_row_trigger
  BEFORE INSERT OR DELETE ON price_current
  FOR EACH ROW EXECUTE FUNCTION price_current_fixed_row();

ALTER TABLE bot_conversations
  ADD COLUMN offer_id UUID,
  ADD COLUMN offer_version BIGINT REFERENCES price_versions(version);

ALTER TABLE orders
  ADD COLUMN quote_version BIGINT REFERENCES price_versions(version);

ALTER TABLE revision_requests
  ADD COLUMN fee_stars INTEGER,
  ADD COLUMN fee_version BIGINT REFERENCES price_versions(version);

DO $$
DECLARE
  inconsistent_count INTEGER;
BEGIN
  SELECT count(*) INTO inconsistent_count
  FROM orders o
  WHERE (o.rush IS NULL AND (
      o.total_stars IS NOT NULL OR o.deposit_stars IS NOT NULL OR o.final_payment_stars IS NOT NULL
    ))
  OR (o.rush IS NOT NULL AND (
      o.total_stars IS NULL OR o.deposit_stars IS NULL OR o.final_payment_stars IS NULL
    ));
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy order quote sets are incomplete; aborting upgrade';
  END IF;

  SELECT count(*) INTO inconsistent_count
  FROM orders o
  WHERE o.total_stars IS NOT NULL AND (
    o.degree IS NULL
    OR o.rush IS NULL
    OR o.deposit_stars IS NULL
    OR o.final_payment_stars IS NULL
    OR o.total_stars <> (
      CASE o.degree
        WHEN 'professional_doctorate' THEN 800
        WHEN 'clinical_specialty_doctorate' THEN 1000
      END
      + CASE WHEN o.rush THEN 150 ELSE 0 END
    )
    OR o.deposit_stars <> o.final_payment_stars
    OR o.deposit_stars <= 0
    OR o.final_payment_stars <= 0
    OR o.deposit_stars + o.final_payment_stars <> o.total_stars
  );
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy order quote does not match Degree, Rush and version 1 rates; aborting upgrade';
  END IF;

  SELECT count(*) INTO inconsistent_count
  FROM invoices i
  JOIN orders o ON o.id = i.order_id
  WHERE i.purpose = 'deposit'
    AND (o.total_stars IS NULL OR i.amount_stars <> o.deposit_stars);
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy deposit invoice does not match its Order obligation; aborting upgrade';
  END IF;

  SELECT count(*) INTO inconsistent_count
  FROM invoices i
  JOIN orders o ON o.id = i.order_id
  WHERE i.purpose = 'final_payment'
    AND (o.total_stars IS NULL OR i.amount_stars <> o.final_payment_stars);
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy final payment invoice does not match its Order obligation; aborting upgrade';
  END IF;

  SELECT count(*) INTO inconsistent_count
  FROM invoices i
  LEFT JOIN revision_requests r ON r.id = i.revision_request_id
  WHERE i.purpose = 'revision_fee'
    AND (
      r.id IS NULL
      OR r.order_id <> i.order_id
      OR NOT r.fee_required
      OR i.amount_stars <> 100
    );
  IF inconsistent_count > 0 THEN
    RAISE EXCEPTION 'Legacy revision fee invoice does not match a chargeable Revision Request; aborting upgrade';
  END IF;
END;
$$;

UPDATE orders SET quote_version = 1 WHERE total_stars IS NOT NULL;

UPDATE revision_requests
SET fee_stars = 100, fee_version = 1
WHERE fee_required;

DO $$
DECLARE
  constraint_row record;
BEGIN
  FOR constraint_row IN
    SELECT conname, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE conrelid = 'orders'::regclass AND contype = 'c'
  LOOP
    IF constraint_row.definition LIKE '%state = ''draft''%'
       OR constraint_row.definition LIKE '%total_stars = (deposit_stars + final_payment_stars)%'
    THEN
      EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', constraint_row.conname);
    END IF;
  END LOOP;
END;
$$;

ALTER TABLE orders
  ADD CONSTRAINT orders_quote_fields_check CHECK (
    (rush IS NULL AND quote_version IS NULL AND total_stars IS NULL
      AND deposit_stars IS NULL AND final_payment_stars IS NULL)
    OR
    (rush IS NOT NULL AND quote_version IS NOT NULL AND total_stars IS NOT NULL
      AND deposit_stars IS NOT NULL AND final_payment_stars IS NOT NULL)
  ),
  ADD CONSTRAINT orders_quote_amounts_check CHECK (
    (total_stars IS NULL AND deposit_stars IS NULL AND final_payment_stars IS NULL)
    OR (
      total_stars > 0 AND deposit_stars > 0 AND final_payment_stars > 0
      AND total_stars = deposit_stars + final_payment_stars
      AND deposit_stars = final_payment_stars
    )
  ),
  ADD CONSTRAINT orders_complete_after_draft_check CHECK (
    state IN ('draft', 'cancelled')
    OR (
      university IS NOT NULL AND degree IS NOT NULL AND major IS NOT NULL AND title IS NOT NULL
      AND rush IS NOT NULL AND quote_version IS NOT NULL
      AND total_stars IS NOT NULL AND deposit_stars IS NOT NULL AND final_payment_stars IS NOT NULL
    )
  );

ALTER TABLE bot_conversations
  ADD CONSTRAINT bot_conversations_offer_fields_check CHECK (
    (offer_id IS NULL AND offer_version IS NULL)
    OR (offer_id IS NOT NULL AND offer_version IS NOT NULL AND draft_order_id IS NOT NULL)
  );

ALTER TABLE revision_requests
  ADD CONSTRAINT revision_requests_fee_check CHECK (
    (fee_required AND fee_stars IS NOT NULL AND fee_stars > 0 AND fee_version IS NOT NULL)
    OR (NOT fee_required AND fee_stars IS NULL AND fee_version IS NULL)
  );

CREATE FUNCTION revision_fee_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.fee_required AND (
    NEW.fee_required IS DISTINCT FROM OLD.fee_required
    OR NEW.fee_stars IS DISTINCT FROM OLD.fee_stars
    OR NEW.fee_version IS DISTINCT FROM OLD.fee_version
  ) THEN
    RAISE EXCEPTION 'Revision fee assessment is immutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER revision_fee_immutable_trigger
  BEFORE UPDATE ON revision_requests
  FOR EACH ROW EXECUTE FUNCTION revision_fee_immutable();
