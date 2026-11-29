-- Esquema inicial. PostgreSQL es la fuente de verdad (ADR-002).

CREATE TABLE campaigns (
  id   text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE agents (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  status            text NOT NULL DEFAULT 'DISCONNECTED'
                    CHECK (status IN ('DISCONNECTED','AVAILABLE','RINGING','BUSY','WRAP_UP')),
  current_call_id   uuid,
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  available_at      timestamptz,
  socket_lost_at    timestamptz,
  calls_received    integer NOT NULL DEFAULT 0,
  calls_accepted    integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agents_status_idx ON agents(status);

CREATE TABLE agent_campaigns (
  agent_id    uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  campaign_id text NOT NULL REFERENCES campaigns(id),
  PRIMARY KEY (agent_id, campaign_id)
);
CREATE INDEX agent_campaigns_campaign_idx ON agent_campaigns(campaign_id);

CREATE TABLE agent_products (
  agent_id uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  product  text NOT NULL,
  PRIMARY KEY (agent_id, product)
);
CREATE INDEX agent_products_product_idx ON agent_products(product);

CREATE TABLE calls (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider             text NOT NULL,
  provider_call_id     text NOT NULL,
  from_number          text NOT NULL,
  campaign_id          text NOT NULL REFERENCES campaigns(id),
  product              text NOT NULL,
  status               text NOT NULL
                       CHECK (status IN ('RECEIVED','QUEUED','RINGING','ASSIGNED','IN_PROGRESS',
                                         'COMPLETED','NO_ANSWER','ABANDONED','FAILED')),
  provider_occurred_at timestamptz,
  received_at          timestamptz NOT NULL,
  queue_expires_at     timestamptz NOT NULL,
  first_ring_at        timestamptz,
  ring_expires_at      timestamptz,
  winner_agent_id      uuid REFERENCES agents(id),
  assigned_at          timestamptz,
  bridged_at           timestamptz,
  ended_at             timestamptz,
  end_reason           text,
  ended_by             text,
  needs_callback       boolean NOT NULL DEFAULT false,
  -- Si hay ganador debe haber marca de asignación (consistencia estructural)
  CONSTRAINT winner_has_assigned_at CHECK (winner_agent_id IS NULL OR assigned_at IS NOT NULL),
  -- Segunda barrera de idempotencia (ADR-007)
  CONSTRAINT calls_provider_unique UNIQUE (provider, provider_call_id)
);
CREATE INDEX calls_status_idx ON calls(status);
CREATE INDEX calls_received_idx ON calls(received_at DESC);
CREATE INDEX calls_queued_idx ON calls(received_at) WHERE status = 'QUEUED';

CREATE TABLE dispatch_attempts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id            uuid NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  agent_id           uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  state              text NOT NULL CHECK (state IN ('RINGING','WON','LOST','REJECTED','CANCELLED')),
  notified_at        timestamptz,
  acked_at           timestamptz,
  claim_attempted_at timestamptz,
  resolved_at        timestamptz,
  resolution_reason  text,
  CONSTRAINT attempt_unique UNIQUE (call_id, agent_id)
);
-- Red de seguridad: como máximo UN ganador por llamada, a nivel de base de datos (ADR-004)
CREATE UNIQUE INDEX one_winner_per_call ON dispatch_attempts(call_id) WHERE state = 'WON';
CREATE INDEX attempts_agent_ringing_idx ON dispatch_attempts(agent_id) WHERE state = 'RINGING';
CREATE INDEX attempts_call_ringing_idx ON dispatch_attempts(call_id) WHERE state = 'RINGING';

CREATE TABLE call_events (
  id          bigserial PRIMARY KEY,
  call_id     uuid REFERENCES calls(id) ON DELETE CASCADE,
  agent_id    uuid,
  type        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL
);
CREATE INDEX call_events_call_idx ON call_events(call_id, id);
CREATE INDEX call_events_type_idx ON call_events(type);

CREATE TABLE webhook_events (
  provider          text NOT NULL,
  provider_event_id text NOT NULL,
  received_at       timestamptz NOT NULL,
  PRIMARY KEY (provider, provider_event_id)
);
