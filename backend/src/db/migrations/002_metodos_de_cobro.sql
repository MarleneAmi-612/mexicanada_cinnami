-- Métodos de cobro (efectivo, fiado), clientes, gastos y corte de caja. Dinero siempre en centavos.

-- Estado nuevo de venta: "on_credit" = entregada a un cliente y aún no pagada (fiado).
ALTER TABLE sales DROP CONSTRAINT sales_status_check;
ALTER TABLE sales ADD CONSTRAINT sales_status_check CHECK (status IN
  ('draft', 'pending_payment', 'paid', 'expired', 'cancelled', 'needs_review', 'on_credit'));

CREATE TABLE clients (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id       uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name               text NOT NULL,
  phone              text,
  notes              text,
  -- NULL = sin límite de fiado.
  credit_limit_cents integer CHECK (credit_limit_cents IS NULL OR credit_limit_cents >= 0),
  active             boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clients_workspace_idx ON clients (workspace_id, lower(name));

ALTER TABLE sales
  ADD COLUMN payment_method      text CHECK (payment_method IN ('codi', 'cash', 'fiado')),
  ADD COLUMN client_id           uuid REFERENCES clients(id),
  ADD COLUMN cash_received_cents integer CHECK (cash_received_cents IS NULL OR cash_received_cents >= 0),
  ADD COLUMN change_cents        integer CHECK (change_cents IS NULL OR change_cents >= 0),
  ADD COLUMN credited_at         timestamptz,
  -- Una venta fiada siempre tiene cliente.
  ADD CONSTRAINT sales_fiado_needs_client CHECK (payment_method IS DISTINCT FROM 'fiado' OR client_id IS NOT NULL);
CREATE INDEX sales_client_idx ON sales (client_id) WHERE client_id IS NOT NULL;

-- Abonos a una venta fiada (en efectivo). request_id evita doble registro por doble clic o reintento.
CREATE TABLE credit_payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  sale_id      uuid NOT NULL REFERENCES sales(id),
  client_id    uuid NOT NULL REFERENCES clients(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  request_id   uuid,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX credit_payments_sale_idx ON credit_payments (sale_id);
CREATE UNIQUE INDEX credit_payments_request_idx ON credit_payments (workspace_id, request_id) WHERE request_id IS NOT NULL;

CREATE TABLE expenses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  concept      text NOT NULL,
  category     text,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  method       text NOT NULL CHECK (method IN ('cash', 'other')),
  spent_on     date NOT NULL,
  voided_at    timestamptz,
  voided_by    uuid REFERENCES users(id),
  void_reason  text,
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_workspace_idx ON expenses (workspace_id, spent_on DESC);

-- Cortes de caja: lo esperado lo calcula SIEMPRE el servidor; el usuario solo cuenta el efectivo.
CREATE TABLE cash_cuts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id     uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  business_date    date NOT NULL,
  opening_cents    integer NOT NULL CHECK (opening_cents >= 0),
  expected_cents   integer NOT NULL,
  counted_cents    integer NOT NULL CHECK (counted_cents >= 0),
  difference_cents integer NOT NULL,
  breakdown        jsonb NOT NULL,
  note             text,
  created_by       uuid REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cash_cuts_workspace_idx ON cash_cuts (workspace_id, business_date DESC, created_at DESC);

-- Las ventas ya cobradas con CoDi antes de esta migración quedan etiquetadas.
UPDATE sales SET payment_method = 'codi' WHERE status = 'paid' AND payment_method IS NULL;
