-- Juguemos v1: modelo de datos (ver "Arquitectura técnica" → Modelo de datos)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_status AS ENUM ('active', 'suspended', 'banned');
CREATE TYPE user_role AS ENUM ('user', 'moderator', 'admin');
CREATE TYPE group_status AS ENUM ('open', 'full', 'in_play', 'played', 'not_played', 'cancelled', 'archived');
CREATE TYPE join_mode AS ENUM ('open', 'approval', 'link');
CREATE TYPE skill_level AS ENUM ('todos', 'principiante', 'intermedio', 'avanzado');
CREATE TYPE membership_status AS ENUM ('enrolled', 'waitlisted', 'requested', 'left', 'expelled', 'rejected');
CREATE TYPE report_target AS ENUM ('user', 'group', 'review', 'message');
CREATE TYPE report_status AS ENUM ('pending', 'confirmed', 'dismissed');
CREATE TYPE sanction_kind AS ENUM ('warning', 'suspension_7d', 'permanent_ban', 'preventive');

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid    text UNIQUE NOT NULL,
  display_name    text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 40),
  phone_encrypted bytea,                -- cifrado en la aplicación (RNF-06); nunca en texto plano
  phone_hash      text UNIQUE,          -- para detectar duplicados y vetos sin descifrar
  avatar_color    smallint NOT NULL DEFAULT 0,
  avatar_url      text,
  favorite_sports text[] NOT NULL DEFAULT '{}',
  status          user_status NOT NULL DEFAULT 'active',
  suspended_until timestamptz,
  role            user_role NOT NULL DEFAULT 'user',
  reputation      numeric(2,1) NOT NULL DEFAULT 5.0,
  verified_at     timestamptz,          -- null = aún no pasó prueba de vida
  terms_version   text,
  terms_accepted_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);

CREATE TABLE verifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('sms', 'liveness')),
  passed       boolean NOT NULL,
  provider_ref text,                    -- id del proveedor; nunca la selfie (RF-01.3)
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fingerprint  text NOT NULL,
  push_token   text,
  platform     text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, fingerprint)
);
CREATE INDEX devices_fingerprint_idx ON devices (fingerprint);

CREATE TABLE banned_identities (
  kind       text NOT NULL CHECK (kind IN ('phone', 'face', 'device')),
  value_hash text NOT NULL,
  reason     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, value_hash)
);

CREATE TABLE sports (
  code     text PRIMARY KEY,
  name     text NOT NULL,
  icon     text NOT NULL,
  synonyms text[] NOT NULL DEFAULT '{}',
  active   boolean NOT NULL DEFAULT true
);

CREATE TABLE venues (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_place_id text UNIQUE,
  name            text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('cancha', 'parque', 'estadio', 'gimnasio', 'club', 'playa')),
  location        geography(Point, 4326) NOT NULL,
  district        text,
  partner         boolean NOT NULL DEFAULT false,   -- cancha asociada (Plan Cancha, fase 2)
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX venues_location_gix ON venues USING gist (location);

CREATE TABLE groups (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id           uuid NOT NULL REFERENCES users(id),
  sport                  text NOT NULL REFERENCES sports(code),
  venue_id               uuid NOT NULL REFERENCES venues(id),
  name                   text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 60),
  description            text CHECK (char_length(description) <= 500),
  starts_at              timestamptz NOT NULL,
  duration_minutes       smallint NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 30 AND 240),
  capacity               smallint NOT NULL CHECK (capacity BETWEEN 2 AND 30),
  level                  skill_level NOT NULL DEFAULT 'todos',
  cost_per_person_cents  integer NOT NULL DEFAULT 0 CHECK (cost_per_person_cents >= 0), -- informativo (v1 no cobra)
  join_mode              join_mode NOT NULL DEFAULT 'open',
  weekly                 boolean NOT NULL DEFAULT false,
  status                 group_status NOT NULL DEFAULT 'open',
  cancel_reason          text,
  paused                 boolean NOT NULL DEFAULT false,  -- organizador con suspensión preventiva (RF-23.2)
  created_at             timestamptz NOT NULL DEFAULT now()
);
-- Ubicación denormalizada desde venues para que la consulta del mapa use un solo índice.
ALTER TABLE groups ADD COLUMN location geography(Point, 4326);
CREATE INDEX groups_location_gix ON groups USING gist (location);
CREATE INDEX groups_active_idx ON groups (starts_at) WHERE status IN ('open', 'full');
CREATE INDEX groups_organizer_idx ON groups (organizer_id, status);

CREATE FUNCTION groups_copy_location() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT location INTO NEW.location FROM venues WHERE id = NEW.venue_id;
  RETURN NEW;
END $$;
CREATE TRIGGER groups_location_trg BEFORE INSERT OR UPDATE OF venue_id ON groups
  FOR EACH ROW EXECUTE FUNCTION groups_copy_location();

CREATE TABLE memberships (
  group_id         uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES users(id),
  status           membership_status NOT NULL,
  waitlist_position integer,
  offer_expires_at timestamptz,          -- plazo para confirmar un cupo liberado (RF-11.2)
  joined_at        timestamptz NOT NULL DEFAULT now(),
  left_at          timestamptz,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id, status);

CREATE TABLE attendance (
  group_id            uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id             uuid NOT NULL REFERENCES users(id),
  checked_in_at       timestamptz,
  checkin_distance_m  smallint,          -- solo la distancia, nunca coordenadas (RF-13.1)
  attended            boolean,           -- null = aún no cerrada
  disputed            boolean NOT NULL DEFAULT false,
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id       uuid NOT NULL REFERENCES groups(id),
  author_id      uuid NOT NULL REFERENCES users(id),
  stars          smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags           text[] NOT NULL DEFAULT '{}',
  body           text CHECK (char_length(body) <= 1000),
  organizer_reply text,
  hidden         boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, author_id)
);

CREATE TABLE kudos (
  group_id   uuid NOT NULL REFERENCES groups(id),
  from_user  uuid NOT NULL REFERENCES users(id),
  to_user    uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, from_user, to_user),
  CHECK (from_user <> to_user)
);

CREATE TABLE blocks (
  blocker_id uuid NOT NULL REFERENCES users(id),
  blocked_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id   uuid NOT NULL REFERENCES users(id),
  target_kind   report_target NOT NULL,
  target_id     uuid NOT NULL,
  target_user_id uuid REFERENCES users(id),  -- dueño de lo denunciado, para la escalera
  reason        text NOT NULL,
  details       text CHECK (char_length(details) <= 1000),
  evidence_paths text[] NOT NULL DEFAULT '{}' CHECK (cardinality(evidence_paths) <= 3),
  status        report_status NOT NULL DEFAULT 'pending',
  severity      text CHECK (severity IN ('leve', 'grave')),
  moderator_id  uuid REFERENCES users(id),
  resolved_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reporter_id, target_kind, target_id)      -- no denunciar dos veces lo mismo (RF-20.4)
);
CREATE INDEX reports_queue_idx ON reports (status, created_at);
CREATE INDEX reports_target_user_idx ON reports (target_user_id, created_at);

CREATE TABLE sanctions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id),
  report_id    uuid REFERENCES reports(id),
  kind         sanction_kind NOT NULL,
  reason       text NOT NULL,
  moderator_id uuid REFERENCES users(id),
  starts_at    timestamptz NOT NULL DEFAULT now(),
  ends_at      timestamptz,
  revoked_at   timestamptz,
  appeal_text  text,
  appeal_at    timestamptz,
  appeal_reviewer_id uuid REFERENCES users(id),
  appeal_result text CHECK (appeal_result IN ('accepted', 'rejected'))
);
CREATE INDEX sanctions_user_idx ON sanctions (user_id, starts_at);

-- Auditoría inmutable de decisiones de moderación (RF-21.5)
CREATE TABLE moderation_log (
  id           bigserial PRIMARY KEY,
  moderator_id uuid NOT NULL REFERENCES users(id),
  action       text NOT NULL,
  target_kind  text NOT NULL,
  target_id    uuid NOT NULL,
  reason       text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE RULE moderation_log_no_update AS ON UPDATE TO moderation_log DO INSTEAD NOTHING;
CREATE RULE moderation_log_no_delete AS ON DELETE TO moderation_log DO INSTEAD NOTHING;
