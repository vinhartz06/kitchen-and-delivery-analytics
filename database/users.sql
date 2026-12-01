CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS app_users (
    user_id         SERIAL PRIMARY KEY,
    email           VARCHAR(128) NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    display_name    VARCHAR(128) NOT NULL,
    role            VARCHAR(32) NOT NULL CHECK (role IN ('owner', 'kitchen_supervisor')),
    restaurant_code VARCHAR(32),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed 1 Owner + 3 Branch-Locked Kitchen Supervisors (idempotent)
INSERT INTO app_users (email, password_hash, display_name, role, restaurant_code)
VALUES
    (
        'owner@kitchen.local',
        crypt('owner123', gen_salt('bf')),
        'Head of Operations',
        'owner',
        NULL
    ),
    (
        'supervisor.indores13@kitchen.local',
        crypt('supervisor123', gen_salt('bf')),
        'Supervisor INDORES13',
        'kitchen_supervisor',
        'INDORES13'
    ),
    (
        'supervisor.bangres18@kitchen.local',
        crypt('supervisor123', gen_salt('bf')),
        'Supervisor BANGRES18',
        'kitchen_supervisor',
        'BANGRES18'
    ),
    (
        'supervisor.chenres12@kitchen.local',
        crypt('supervisor123', gen_salt('bf')),
        'Supervisor CHENRES12',
        'kitchen_supervisor',
        'CHENRES12'
    )
ON CONFLICT (email) DO UPDATE SET
    password_hash   = EXCLUDED.password_hash,
    display_name    = EXCLUDED.display_name,
    role            = EXCLUDED.role,
    restaurant_code = EXCLUDED.restaurant_code,
    is_active       = TRUE;

-- Secure RPC function: verifies password hash without exposing password_hash to the browser
CREATE OR REPLACE FUNCTION verify_local_login(p_email TEXT, p_password TEXT)
RETURNS TABLE (
    user_id         INTEGER,
    email           VARCHAR(128),
    display_name    VARCHAR(128),
    role            VARCHAR(32),
    restaurant_code VARCHAR(32)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    RETURN QUERY
    SELECT
        u.user_id,
        u.email,
        u.display_name,
        u.role,
        u.restaurant_code
    FROM app_users u
    WHERE LOWER(u.email) = LOWER(TRIM(p_email))
      AND u.is_active = TRUE
      AND u.password_hash = crypt(p_password, u.password_hash)
    LIMIT 1;
END;
$$;

-- Protect app_users from direct table reads; allow RPC execution for Supabase PostgREST
ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE app_users FROM anon, authenticated;
        GRANT EXECUTE ON FUNCTION verify_local_login(TEXT, TEXT) TO anon, authenticated;
    END IF;
END
$$;
