-- Forward-only initial schema for Open Science v1.
-- All tables and invariants from the persistent data model specification.

CREATE TABLE customers (
  phone_e164 TEXT PRIMARY KEY CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_chat_bindings (
  chat_id TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL,
  phone_e164 TEXT NOT NULL REFERENCES customers(phone_e164),
  verified_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX customer_chat_bindings_phone_e164_idx ON customer_chat_bindings(phone_e164);

CREATE TABLE telegram_updates (
  update_id BIGINT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL,
  processed_at TIMESTAMPTZ
);

CREATE TABLE bot_conversations (
  chat_id TEXT PRIMARY KEY,
  step TEXT CHECK (step IS NULL OR length(step) > 0),
  draft_order_id UUID,
  revision_request_id UUID,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE orders (
  id UUID PRIMARY KEY,
  customer_phone TEXT NOT NULL REFERENCES customers(phone_e164),
  service TEXT NOT NULL CHECK (service = 'proposal_writing'),
  state TEXT NOT NULL CHECK (state IN (
    'draft',
    'awaiting_acceptance',
    'in_progress',
    'awaiting_final_payment',
    'delivered',
    'in_revision',
    'cancelled'
  )),
  declaration_accepted_at TIMESTAMPTZ,
  university TEXT,
  degree TEXT CHECK (degree IS NULL OR degree IN (
    'professional_doctorate',
    'clinical_specialty_doctorate'
  )),
  major TEXT CHECK (major IS NULL OR major IN (
    'medicine',
    'dentistry',
    'pharmacy',
    'internal_medicine',
    'general_surgery'
  )),
  title TEXT,
  rush BOOLEAN,
  total_stars INTEGER,
  deposit_stars INTEGER,
  final_payment_stars INTEGER,
  accepted_at TIMESTAMPTZ,
  deadline_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  deadline_missed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CHECK (
    major IS NULL OR degree IS NULL OR
    (degree = 'professional_doctorate' AND major IN ('medicine', 'dentistry', 'pharmacy')) OR
    (degree = 'clinical_specialty_doctorate' AND major IN ('internal_medicine', 'general_surgery'))
  ),
  CHECK (
    state = 'draft' OR (
      university IS NOT NULL AND degree IS NOT NULL AND major IS NOT NULL AND
      title IS NOT NULL AND rush IS NOT NULL AND
      total_stars IS NOT NULL AND deposit_stars IS NOT NULL AND final_payment_stars IS NOT NULL
    )
  ),
  CHECK (
    (total_stars IS NULL AND deposit_stars IS NULL AND final_payment_stars IS NULL) OR (
      total_stars > 0 AND deposit_stars > 0 AND final_payment_stars > 0 AND
      total_stars = deposit_stars + final_payment_stars AND
      deposit_stars = final_payment_stars
    )
  ),
  CHECK (accepted_at IS NULL OR deadline_at IS NOT NULL)
);
CREATE UNIQUE INDEX orders_active_customer_slot_unique
  ON orders(customer_phone)
  WHERE state IN ('draft', 'awaiting_acceptance', 'in_progress', 'awaiting_final_payment');

CREATE TABLE revision_requests (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  status TEXT NOT NULL CHECK (status IN ('submitted', 'confirmed', 'fulfilled', 'withdrawn')),
  content_text TEXT,
  docx_file_id TEXT,
  docx_file_unique_id TEXT,
  docx_file_name TEXT,
  docx_file_size BIGINT CHECK (docx_file_size IS NULL OR docx_file_size > 0),
  docx_updated_at TIMESTAMPTZ,
  fee_required BOOLEAN NOT NULL DEFAULT FALSE,
  charge_kind TEXT CHECK (charge_kind IS NULL OR charge_kind IN ('free', 'fee')),
  confirmed_at TIMESTAMPTZ,
  fulfilled_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  turnaround_deadline_at TIMESTAMPTZ,
  deadline_missed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CHECK (content_text IS NOT NULL OR docx_file_id IS NOT NULL),
  CHECK (status <> 'confirmed' OR (confirmed_at IS NOT NULL AND turnaround_deadline_at IS NOT NULL)),
  CHECK (status <> 'fulfilled' OR fulfilled_at IS NOT NULL),
  CHECK (status <> 'withdrawn' OR withdrawn_at IS NOT NULL)
);
CREATE UNIQUE INDEX revision_requests_active_order_unique
  ON revision_requests(order_id)
  WHERE status IN ('submitted', 'confirmed');

CREATE TABLE order_revision_entitlements (
  order_id UUID PRIMARY KEY REFERENCES orders(id),
  free_revision_spent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE invoices (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  revision_request_id UUID REFERENCES revision_requests(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('deposit', 'final_payment', 'revision_fee')),
  amount_stars INTEGER NOT NULL CHECK (amount_stars > 0),
  payload TEXT NOT NULL UNIQUE,
  telegram_invoice_link TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  CHECK ((purpose = 'revision_fee') = (revision_request_id IS NOT NULL))
);
CREATE UNIQUE INDEX invoices_order_purpose_unique
  ON invoices(order_id, purpose)
  WHERE purpose IN ('deposit', 'final_payment');
CREATE UNIQUE INDEX invoices_revision_unique
  ON invoices(revision_request_id)
  WHERE purpose = 'revision_fee';

CREATE TABLE payments (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  revision_request_id UUID REFERENCES revision_requests(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('deposit', 'final_payment', 'revision_fee')),
  amount_stars INTEGER NOT NULL CHECK (amount_stars > 0),
  telegram_payment_charge_id TEXT NOT NULL UNIQUE,
  provider_payment_charge_id TEXT,
  telegram_user_id TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL,
  applied_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  CHECK ((purpose = 'revision_fee') = (revision_request_id IS NOT NULL))
);
CREATE UNIQUE INDEX payments_applied_order_purpose_unique
  ON payments(order_id, purpose)
  WHERE applied_at IS NOT NULL AND refunded_at IS NULL AND purpose IN ('deposit', 'final_payment');
CREATE UNIQUE INDEX payments_applied_revision_fee_unique
  ON payments(revision_request_id)
  WHERE applied_at IS NOT NULL AND refunded_at IS NULL AND purpose = 'revision_fee';

CREATE TABLE deliverables (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  version INTEGER NOT NULL CHECK (version >= 1),
  revision_request_id UUID REFERENCES revision_requests(id),
  file_name TEXT NOT NULL,
  telegram_chat_id TEXT NOT NULL,
  telegram_message_id BIGINT NOT NULL,
  telegram_file_id TEXT NOT NULL,
  telegram_file_unique_id TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  uploaded_at TIMESTAMPTZ NOT NULL,
  delivered_at TIMESTAMPTZ,
  UNIQUE (order_id, version)
);
CREATE UNIQUE INDEX deliverables_revision_unique
  ON deliverables(revision_request_id)
  WHERE revision_request_id IS NOT NULL;

CREATE TABLE manager_login_challenges (
  id UUID PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);

CREATE TABLE manager_sessions (
  id UUID PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK (expires_at > created_at)
);

CREATE TABLE jobs (
  id UUID PRIMARY KEY,
  kind TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  run_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL CHECK (max_attempts > 0),
  locked_until TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ
);
CREATE INDEX jobs_status_run_at_idx ON jobs(status, run_at);
