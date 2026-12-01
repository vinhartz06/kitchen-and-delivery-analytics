-- 1. DIMENSION TABLES
CREATE TABLE IF NOT EXISTS dim_branch (
    branch_key       SERIAL PRIMARY KEY,
    restaurant_code  VARCHAR(32) NOT NULL UNIQUE,
    city_type        VARCHAR(32) NOT NULL DEFAULT 'Unknown',
    latitude         NUMERIC(9, 6),
    longitude        NUMERIC(9, 6)
);

CREATE TABLE IF NOT EXISTS dim_time (
    date_key         INTEGER PRIMARY KEY, -- Format: YYYYMMDDHH (e.g., 2022031911)
    order_date       DATE NOT NULL,
    day_of_week      VARCHAR(16) NOT NULL,
    week_number      INTEGER NOT NULL CHECK (week_number BETWEEN 1 AND 53),
    order_hour       INTEGER NOT NULL CHECK (order_hour BETWEEN 0 AND 23),
    shift_period     VARCHAR(32) NOT NULL CHECK (shift_period IN ('Lunch Peak', 'Dinner Peak', 'Off-Peak')),
    is_festival      BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS dim_environment (
    env_key           SERIAL PRIMARY KEY,
    weather_condition VARCHAR(32) NOT NULL,
    traffic_density   VARCHAR(32) NOT NULL,
    vehicle_type      VARCHAR(32) NOT NULL,
    CONSTRAINT uq_dim_environment UNIQUE (weather_condition, traffic_density, vehicle_type)
);

-- 2. FACT & AUDIT TABLES
CREATE TABLE IF NOT EXISTS fact_orders (
    order_id              VARCHAR(32) PRIMARY KEY,
    date_key              INTEGER NOT NULL REFERENCES dim_time(date_key),
    branch_key            INTEGER NOT NULL REFERENCES dim_branch(branch_key),
    env_key               INTEGER NOT NULL REFERENCES dim_environment(env_key),
    kitchen_prep_mins     NUMERIC(6, 2) NOT NULL CHECK (kitchen_prep_mins >= 0),
    courier_delivery_mins NUMERIC(6, 2) NOT NULL CHECK (courier_delivery_mins >= 0),
    distance_km           NUMERIC(8, 2) NOT NULL CHECK (distance_km >= 0),
    multiple_deliveries   INTEGER NOT NULL DEFAULT 0 CHECK (multiple_deliveries >= 0),
    gross_amount          NUMERIC(12, 2) NOT NULL CHECK (gross_amount >= 0),
    commission_amount     NUMERIC(12, 2) NOT NULL CHECK (commission_amount >= 0),
    net_revenue           NUMERIC(12, 2) NOT NULL CHECK (net_revenue >= 0),
    complaint_category    VARCHAR(64) NOT NULL,
    delivery_rating       NUMERIC(3, 1) CHECK (delivery_rating IS NULL OR (delivery_rating >= 1.0 AND delivery_rating <= 5.0)),
    kitchen_station       VARCHAR(32) NOT NULL,
    packaging_type        VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS fact_settlement_audit (
    audit_id           SERIAL PRIMARY KEY,
    branch_key         INTEGER NOT NULL REFERENCES dim_branch(branch_key),
    week_number        INTEGER NOT NULL CHECK (week_number BETWEEN 1 AND 53),
    pdf_filename       VARCHAR(128) NOT NULL,
    system_net_revenue NUMERIC(14, 2) NOT NULL,
    pdf_claimed_payout NUMERIC(14, 2) NOT NULL,
    variance_amount    NUMERIC(14, 2) NOT NULL,
    audit_status       VARCHAR(20) NOT NULL CHECK (audit_status IN ('Matched', 'Discrepancy')),
    CONSTRAINT uq_settlement_branch_week UNIQUE (branch_key, week_number)
);

CREATE TABLE IF NOT EXISTS etl_quality_logs (
    run_id              SERIAL PRIMARY KEY,
    execution_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source_name         VARCHAR(128) NOT NULL,
    raw_row_count       INTEGER NOT NULL CHECK (raw_row_count >= 0),
    valid_row_count     INTEGER NOT NULL CHECK (valid_row_count >= 0),
    duplicate_removed   INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_removed >= 0),
    null_imputed        INTEGER NOT NULL DEFAULT 0 CHECK (null_imputed >= 0),
    dq_score_pct        NUMERIC(5, 2) NOT NULL CHECK (dq_score_pct BETWEEN 0 AND 100)
);

-- 3. ANALYTICAL INDEXES
CREATE INDEX IF NOT EXISTS idx_fact_orders_date_key ON fact_orders(date_key);
CREATE INDEX IF NOT EXISTS idx_fact_orders_branch_key ON fact_orders(branch_key);
CREATE INDEX IF NOT EXISTS idx_fact_orders_env_key ON fact_orders(env_key);
CREATE INDEX IF NOT EXISTS idx_fact_orders_complaint ON fact_orders(complaint_category);
CREATE INDEX IF NOT EXISTS idx_dim_time_order_date ON dim_time(order_date);
CREATE INDEX IF NOT EXISTS idx_dim_time_week ON dim_time(week_number);
CREATE INDEX IF NOT EXISTS idx_fact_settlement_branch_week ON fact_settlement_audit(branch_key, week_number);
CREATE INDEX IF NOT EXISTS idx_fact_settlement_status ON fact_settlement_audit(audit_status);


-- 4. GOVERNANCE DATABASE VIEWS
-- Operational view for kitchen_supervisor: excludes all financial columns
CREATE OR REPLACE VIEW vw_kitchen_supervisor_orders
WITH (security_invoker = true) AS
SELECT
    f.order_id,
    f.date_key,
    t.order_date,
    t.day_of_week,
    t.week_number,
    t.order_hour,
    t.shift_period,
    t.is_festival,
    f.branch_key,
    b.restaurant_code,
    b.city_type,
    f.env_key,
    e.weather_condition,
    e.traffic_density,
    e.vehicle_type,
    f.kitchen_prep_mins,
    f.courier_delivery_mins,
    f.distance_km,
    f.multiple_deliveries,
    f.complaint_category,
    f.delivery_rating,
    f.kitchen_station,
    f.packaging_type
FROM fact_orders f
JOIN dim_time t ON f.date_key = t.date_key
JOIN dim_branch b ON f.branch_key = b.branch_key
JOIN dim_environment e ON f.env_key = e.env_key;

-- Full executive view for owner: includes financial metrics
CREATE OR REPLACE VIEW vw_owner_orders
WITH (security_invoker = true) AS
SELECT
    f.order_id,
    f.date_key,
    t.order_date,
    t.day_of_week,
    t.week_number,
    t.order_hour,
    t.shift_period,
    t.is_festival,
    f.branch_key,
    b.restaurant_code,
    b.city_type,
    b.latitude,
    b.longitude,
    f.env_key,
    e.weather_condition,
    e.traffic_density,
    e.vehicle_type,
    f.kitchen_prep_mins,
    f.courier_delivery_mins,
    f.distance_km,
    f.multiple_deliveries,
    f.gross_amount,
    f.commission_amount,
    f.net_revenue,
    f.complaint_category,
    f.delivery_rating,
    f.kitchen_station,
    f.packaging_type
FROM fact_orders f
JOIN dim_time t ON f.date_key = t.date_key
JOIN dim_branch b ON f.branch_key = b.branch_key
JOIN dim_environment e ON f.env_key = e.env_key;

-- Executive settlement audit view for owner
CREATE OR REPLACE VIEW vw_owner_settlement_audit
WITH (security_invoker = true) AS
SELECT
    a.audit_id,
    a.branch_key,
    b.restaurant_code,
    b.city_type,
    a.week_number,
    a.pdf_filename,
    a.system_net_revenue,
    a.pdf_claimed_payout,
    a.variance_amount,
    a.audit_status
FROM fact_settlement_audit a
JOIN dim_branch b ON a.branch_key = b.branch_key;

-- 5. ROLE-BASED ACCESS CONTROL (RBAC) & ROW-LEVEL SECURITY (RLS)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eds_owner') THEN
        CREATE ROLE eds_owner NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eds_kitchen_supervisor') THEN
        CREATE ROLE eds_kitchen_supervisor NOLOGIN;
    END IF;
END
$$;

-- Owner privileges: full read access to all Star Schema tables and views
GRANT SELECT ON dim_branch, dim_time, dim_environment, fact_orders, fact_settlement_audit, etl_quality_logs TO eds_owner;
GRANT SELECT ON vw_kitchen_supervisor_orders, vw_owner_orders, vw_owner_settlement_audit TO eds_owner;

-- Kitchen Supervisor privileges: strictly non-financial columns & operational view only
REVOKE ALL ON fact_orders, fact_settlement_audit FROM eds_kitchen_supervisor;
GRANT SELECT ON dim_branch, dim_time, dim_environment, etl_quality_logs TO eds_kitchen_supervisor;
GRANT SELECT (
    order_id,
    date_key,
    branch_key,
    env_key,
    kitchen_prep_mins,
    courier_delivery_mins,
    distance_km,
    multiple_deliveries,
    complaint_category,
    delivery_rating,
    kitchen_station,
    packaging_type
) ON fact_orders TO eds_kitchen_supervisor;
GRANT SELECT ON vw_kitchen_supervisor_orders TO eds_kitchen_supervisor;

-- Enable Row-Level Security on all core tables
ALTER TABLE dim_branch ENABLE ROW LEVEL SECURITY;
ALTER TABLE dim_time ENABLE ROW LEVEL SECURITY;
ALTER TABLE dim_environment ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_settlement_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE etl_quality_logs ENABLE ROW LEVEL SECURITY;

-- Drop existing policies for idempotent re-runs
DROP POLICY IF EXISTS p_dim_branch_read ON dim_branch;
DROP POLICY IF EXISTS p_dim_time_read ON dim_time;
DROP POLICY IF EXISTS p_dim_env_read ON dim_environment;
DROP POLICY IF EXISTS p_etl_logs_read ON etl_quality_logs;
DROP POLICY IF EXISTS p_fact_orders_owner ON fact_orders;
DROP POLICY IF EXISTS p_fact_orders_supervisor ON fact_orders;
DROP POLICY IF EXISTS p_settlement_owner ON fact_settlement_audit;
DROP POLICY IF EXISTS p_settlement_supervisor_deny ON fact_settlement_audit;

-- Shared dimension & quality log read policies
CREATE POLICY p_dim_branch_read ON dim_branch
    FOR SELECT TO eds_owner, eds_kitchen_supervisor
    USING (
        pg_has_role(CURRENT_USER, 'eds_owner', 'member')
        OR NULLIF(current_setting('app.branch_key', true), '') IS NULL
        OR branch_key = current_setting('app.branch_key', true)::INTEGER
    );

CREATE POLICY p_dim_time_read ON dim_time
    FOR SELECT TO eds_owner, eds_kitchen_supervisor
    USING (true);

CREATE POLICY p_dim_env_read ON dim_environment
    FOR SELECT TO eds_owner, eds_kitchen_supervisor
    USING (true);

CREATE POLICY p_etl_logs_read ON etl_quality_logs
    FOR SELECT TO eds_owner, eds_kitchen_supervisor
    USING (true);

-- fact_orders RLS: owner sees all branches; kitchen_supervisor can be scoped to app.branch_key
CREATE POLICY p_fact_orders_owner ON fact_orders
    FOR SELECT TO eds_owner
    USING (true);

CREATE POLICY p_fact_orders_supervisor ON fact_orders
    FOR SELECT TO eds_kitchen_supervisor
    USING (
        NULLIF(current_setting('app.branch_key', true), '') IS NULL
        OR branch_key = current_setting('app.branch_key', true)::INTEGER
    );

-- fact_settlement_audit RLS: strictly owner-only
CREATE POLICY p_settlement_owner ON fact_settlement_audit
    FOR SELECT TO eds_owner
    USING (true);

CREATE POLICY p_settlement_supervisor_deny ON fact_settlement_audit
    FOR SELECT TO eds_kitchen_supervisor
    USING (false);

-- Supabase PostgREST (authenticated ONLY, strict zero-trust JWT RLS — no anon access)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON dim_branch, dim_time, dim_environment, fact_orders, fact_settlement_audit, etl_quality_logs FROM anon;
        REVOKE ALL ON vw_kitchen_supervisor_orders, vw_owner_orders, vw_owner_settlement_audit FROM anon;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT SELECT ON dim_branch, dim_time, dim_environment, fact_orders, fact_settlement_audit, etl_quality_logs TO authenticated;
        GRANT SELECT ON vw_kitchen_supervisor_orders, vw_owner_orders, vw_owner_settlement_audit TO authenticated;

        DROP POLICY IF EXISTS p_supa_dim_branch ON dim_branch;
        DROP POLICY IF EXISTS p_supa_dim_time ON dim_time;
        DROP POLICY IF EXISTS p_supa_dim_env ON dim_environment;
        DROP POLICY IF EXISTS p_supa_etl_logs ON etl_quality_logs;
        DROP POLICY IF EXISTS p_supa_fact_orders ON fact_orders;
        DROP POLICY IF EXISTS p_supa_settlement ON fact_settlement_audit;

        CREATE POLICY p_supa_dim_branch ON dim_branch
            FOR SELECT TO authenticated
            USING (
                COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', auth.jwt() -> 'user_metadata' ->> 'role', 'owner') = 'owner'
                OR NULLIF(COALESCE(auth.jwt() -> 'app_metadata' ->> 'restaurant_code', auth.jwt() -> 'user_metadata' ->> 'restaurant_code'), '') IS NULL
                OR UPPER(restaurant_code) = UPPER(COALESCE(auth.jwt() -> 'app_metadata' ->> 'restaurant_code', auth.jwt() -> 'user_metadata' ->> 'restaurant_code'))
            );

        CREATE POLICY p_supa_dim_time ON dim_time
            FOR SELECT TO authenticated
            USING (true);

        CREATE POLICY p_supa_dim_env ON dim_environment
            FOR SELECT TO authenticated
            USING (true);

        CREATE POLICY p_supa_etl_logs ON etl_quality_logs
            FOR SELECT TO authenticated
            USING (true);

        CREATE POLICY p_supa_fact_orders ON fact_orders
            FOR SELECT TO authenticated
            USING (
                COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', auth.jwt() -> 'user_metadata' ->> 'role', 'owner') = 'owner'
                OR NULLIF(COALESCE(auth.jwt() -> 'app_metadata' ->> 'restaurant_code', auth.jwt() -> 'user_metadata' ->> 'restaurant_code'), '') IS NULL
                OR branch_key IN (
                    SELECT b.branch_key FROM dim_branch b
                    WHERE UPPER(b.restaurant_code) = UPPER(COALESCE(auth.jwt() -> 'app_metadata' ->> 'restaurant_code', auth.jwt() -> 'user_metadata' ->> 'restaurant_code'))
                )
            );

        CREATE POLICY p_supa_settlement ON fact_settlement_audit
            FOR SELECT TO authenticated
            USING (
                COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', auth.jwt() -> 'user_metadata' ->> 'role', '') = 'owner'
            );
    END IF;
END
$$;
