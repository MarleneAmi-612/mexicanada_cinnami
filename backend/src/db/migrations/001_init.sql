-- Mexicanada: esquema inicial. Dinero siempre en centavos (enteros).

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  name          text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspaces (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('personal', 'comercial')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

-- Módulos (widgets) instalados en un espacio. Desactivar NO borra datos.
CREATE TABLE workspace_widgets (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  widget_id    text NOT NULL,
  version      text NOT NULL,
  status       text NOT NULL CHECK (status IN ('active', 'disabled')),
  config       jsonb NOT NULL DEFAULT '{}'::jsonb,
  installed_at timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, widget_id)
);

CREATE TABLE conversation_messages (
  id           bigserial PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES users(id),
  role         text NOT NULL CHECK (role IN ('user', 'assistant')),
  content      text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Propuestas de la IA. Nada se instala hasta que el usuario aprueba.
CREATE TABLE proposals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by   uuid REFERENCES users(id),
  source_text  text NOT NULL,
  summary      text NOT NULL,
  items        jsonb NOT NULL,
  status       text NOT NULL CHECK (status IN ('proposed', 'approved', 'rejected')),
  decided_by   uuid REFERENCES users(id),
  decided_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id        uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name                text NOT NULL,
  price_cents         integer NOT NULL CHECK (price_cents >= 0),
  stock               integer NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 5,
  active              boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_workspace_idx ON products (workspace_id);

CREATE TABLE sales (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status       text NOT NULL CHECK (status IN
                 ('draft', 'pending_payment', 'paid', 'expired', 'cancelled', 'needs_review')),
  total_cents  integer NOT NULL CHECK (total_cents >= 0),
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  paid_at      timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_workspace_idx ON sales (workspace_id, created_at DESC);

CREATE TABLE sale_items (
  id               bigserial PRIMARY KEY,
  sale_id          uuid NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id       uuid NOT NULL REFERENCES products(id),
  name_snapshot    text NOT NULL,
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  qty              integer NOT NULL CHECK (qty > 0)
);

CREATE TABLE inventory_movements (
  id           bigserial PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  product_id   uuid NOT NULL REFERENCES products(id),
  delta        integer NOT NULL,
  reason       text NOT NULL CHECK (reason IN ('initial', 'adjustment', 'sale')),
  sale_id      uuid REFERENCES sales(id),
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- Garantía en la base: el inventario se descuenta UNA sola vez por producto y venta.
CREATE UNIQUE INDEX inventory_sale_once_idx
  ON inventory_movements (sale_id, product_id) WHERE reason = 'sale';

-- numRef de CoDi: 1 a 7 dígitos, único por intento de cobro.
CREATE SEQUENCE numref_seq START 1 MINVALUE 1 MAXVALUE 9999999 NO CYCLE;

CREATE TABLE payment_attempts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  sale_id      uuid NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  status       text NOT NULL CHECK (status IN
                 ('creating', 'pending', 'paid', 'expired', 'uncertain', 'failed')),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  num_ref      integer NOT NULL UNIQUE,
  pey_qr_id    text UNIQUE,
  qr_string    text,
  expires_at   timestamptz,
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
-- Garantía en la base: nunca dos cobros vivos para la misma venta (evita QR duplicados).
CREATE UNIQUE INDEX payment_attempt_live_idx
  ON payment_attempts (sale_id) WHERE status IN ('creating', 'pending', 'uncertain');

CREATE TABLE payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  sale_id       uuid NOT NULL REFERENCES sales(id),
  attempt_id    uuid NOT NULL REFERENCES payment_attempts(id),
  transaction_id text NOT NULL UNIQUE,
  amount_cents  integer NOT NULL,
  paid_at       timestamptz NOT NULL,
  source        text NOT NULL CHECK (source IN ('webhook', 'poll')),
  status        text NOT NULL CHECK (status IN ('applied', 'review')),
  review_reason text,
  raw           jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Bitácora de eventos de pey, deduplicada por webhook-id.
CREATE TABLE webhook_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id   text NOT NULL UNIQUE,
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  outcome      text,
  detail       text
);

CREATE TABLE audit_log (
  id            bigserial PRIMARY KEY,
  workspace_id  uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id),
  actor_kind    text NOT NULL CHECK (actor_kind IN ('user', 'system', 'ai', 'pey')),
  action        text NOT NULL,
  entity        text NOT NULL,
  entity_id     text,
  details       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_workspace_idx ON audit_log (workspace_id, created_at DESC);
