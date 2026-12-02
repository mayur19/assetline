-- Spare-parts ledger (SPEC §8). Every change to stock goes through the
-- movements log; stock rows are a materialised view of it that must always
-- agree with the log.

CREATE TABLE IF NOT EXISTS stock (
  part        integer NOT NULL,
  location    integer NOT NULL,
  on_hand     integer NOT NULL,
  reserved    integer NOT NULL DEFAULT 0,
  PRIMARY KEY (part, location),
  CONSTRAINT on_hand_not_negative CHECK (on_hand >= 0),
  CONSTRAINT reserved_not_negative CHECK (reserved >= 0),
  CONSTRAINT reserved_covered CHECK (reserved <= on_hand)
);

CREATE TABLE IF NOT EXISTS reservations (
  id          text PRIMARY KEY,
  op_key      text NOT NULL,
  task        bigint NOT NULL,
  part        integer NOT NULL,
  location    integer NOT NULL,
  qty         integer NOT NULL CHECK (qty > 0),
  state       text NOT NULL CHECK (state IN ('ACTIVE', 'ISSUED', 'RELEASED', 'EXPIRED')),
  created_seq bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS reservations_task ON reservations (task);

CREATE TABLE IF NOT EXISTS movements (
  seq            bigserial PRIMARY KEY,
  op_key         text NOT NULL,
  kind           text NOT NULL,
  part           integer NOT NULL,
  location       integer NOT NULL,
  d_on_hand      integer NOT NULL,
  d_reserved     integer NOT NULL,
  reservation    text
);

CREATE INDEX IF NOT EXISTS movements_key ON movements (op_key);

-- One row per operation key, written in the same transaction as its
-- movements, so a retried operation can return the stored outcome.
CREATE TABLE IF NOT EXISTS op_results (
  op_key      text PRIMARY KEY,
  result      jsonb NOT NULL
);
