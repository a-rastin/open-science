-- Record the Degree attached to a pending Price Offer so a stale action
-- cannot bind after the Draft's Degree changes. No new CREATE TABLE is needed.

ALTER TABLE bot_conversations
  ADD COLUMN offer_degree TEXT CHECK (
    offer_degree IS NULL OR offer_degree IN (
      'clinical_subspecialty_doctorate',
      'clinical_specialty_doctorate',
      'professional_doctorate',
      'phd',
      'masters'
    )
  );
