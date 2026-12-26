CREATE TABLE IF NOT EXISTS client_portal_login_codes (
  id bigserial PRIMARY KEY,
  portal_user_id bigint NOT NULL REFERENCES client_portal_users(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_portal_login_codes_email_created_idx
  ON client_portal_login_codes (email, created_at DESC);
