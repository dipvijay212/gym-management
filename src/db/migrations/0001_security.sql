-- Hand-written: rules that must hold even if application code has a bug.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
-- One membership at a time per member. Cancelled ones do not count.
ALTER TABLE memberships ADD CONSTRAINT memberships_no_overlap
  EXCLUDE USING gist (gym_id WITH =, member_id WITH =, daterange(start_date, end_date, '[]') WITH &&)
  WHERE (cancelled_at IS NULL);
--> statement-breakpoint
-- Payments and audit logs are append-only.
CREATE FUNCTION block_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be changed or deleted', TG_TABLE_NAME;
END $$;
--> statement-breakpoint
CREATE TRIGGER payments_append_only BEFORE UPDATE OR DELETE ON payments FOR EACH ROW EXECUTE FUNCTION block_change();
--> statement-breakpoint
CREATE TRIGGER saas_payments_append_only BEFORE UPDATE OR DELETE ON gym_subscription_payments FOR EACH ROW EXECUTE FUNCTION block_change();
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION block_change();
--> statement-breakpoint
CREATE FUNCTION current_gym() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.gym_id', true), '')::uuid
$$;
--> statement-breakpoint
CREATE FUNCTION today_ist() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date
$$;
--> statement-breakpoint
-- Status is always calculated, never stored. The end date is inclusive.
CREATE FUNCTION membership_status(p_start date, p_end date, p_cancelled timestamptz, p_today date)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_cancelled IS NOT NULL THEN 'cancelled'
    WHEN p_start > p_today THEN 'upcoming'
    WHEN p_end < p_today THEN 'expired'
    WHEN p_end - p_today <= 7 THEN 'expiring'
    ELSE 'active'
  END
$$;
--> statement-breakpoint
-- Dues are always calculated. A void reopens the due; a refund does not.
CREATE VIEW membership_balances WITH (security_invoker = true) AS
SELECT
  ms.id, ms.gym_id, ms.member_id, ms.start_date, ms.end_date, ms.due_date, ms.cancelled_at, ms.total_paise,
  (ms.opening_paid_paise + coalesce(p.paid, 0))::bigint AS paid_paise,
  coalesce(p.refunded, 0)::bigint AS refunded_paise,
  CASE WHEN ms.cancelled_at IS NOT NULL THEN 0
       ELSE ms.total_paise - ms.opening_paid_paise - coalesce(p.paid, 0) END::bigint AS due_paise
FROM memberships ms
LEFT JOIN LATERAL (
  SELECT
    sum(CASE type WHEN 'payment' THEN amount_paise WHEN 'void' THEN -amount_paise ELSE 0 END) AS paid,
    sum(CASE type WHEN 'refund' THEN amount_paise ELSE 0 END) AS refunded
  FROM payments WHERE payments.gym_id = ms.gym_id AND payments.membership_id = ms.id
) p ON true;
--> statement-breakpoint
-- One row per member: the membership that matters today, overall status and total dues.
-- "expiring" is only used when no renewal is already lined up.
CREATE FUNCTION member_overview(p_today date)
RETURNS TABLE (
  member_id uuid, status text, membership_id uuid, plan_name text,
  start_date date, end_date date, last_end_date date, due_paise bigint, next_due_date date
) LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT
    m.id,
    CASE
      WHEN cur.id IS NULL THEN 'none'
      WHEN cur.st = 'expiring' AND agg.last_end > cur.end_date THEN 'active'
      ELSE cur.st
    END,
    cur.id, cur.plan_name, cur.start_date, cur.end_date, agg.last_end, coalesce(agg.due, 0)::bigint, agg.next_due
  FROM members m
  LEFT JOIN LATERAL (
    SELECT ms.id, ms.plan_name, ms.start_date, ms.end_date,
           membership_status(ms.start_date, ms.end_date, ms.cancelled_at, p_today) AS st
    FROM memberships ms
    WHERE ms.gym_id = m.gym_id AND ms.member_id = m.id
    ORDER BY
      CASE membership_status(ms.start_date, ms.end_date, ms.cancelled_at, p_today)
        WHEN 'active' THEN 1 WHEN 'expiring' THEN 1 WHEN 'upcoming' THEN 2 WHEN 'expired' THEN 3 ELSE 4 END,
      CASE WHEN ms.start_date > p_today THEN ms.start_date - p_today ELSE p_today - ms.end_date END
    LIMIT 1
  ) cur ON true
  LEFT JOIN LATERAL (
    SELECT max(b.end_date) FILTER (WHERE b.cancelled_at IS NULL) AS last_end,
           sum(b.due_paise) AS due,
           min(b.due_date) FILTER (WHERE b.due_paise > 0) AS next_due
    FROM membership_balances b
    WHERE b.gym_id = m.gym_id AND b.member_id = m.id
  ) agg ON true
$$;
--> statement-breakpoint
-- Row Level Security. The app connects as app_user, which only ever sees the gym in app.gym_id.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','sessions','accounts','verifications','rate_limits','gyms','gym_users','saas_plans',
    'gym_subscriptions','gym_subscription_payments','audit_logs','gym_counters','members','plans','memberships',
    'payments','attendance','follow_ups'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['gym_users','gym_subscriptions','audit_logs','gym_counters','members','plans','memberships',
    'payments','attendance','follow_ups'] LOOP
    EXECUTE format('CREATE POLICY gym_isolation ON %I TO app_user USING (gym_id = (SELECT current_gym())) WITH CHECK (gym_id = (SELECT current_gym()))', t);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE POLICY own_gym ON gyms TO app_user USING (id = (SELECT current_gym())) WITH CHECK (id = (SELECT current_gym()));
--> statement-breakpoint
CREATE POLICY same_gym_users ON users FOR SELECT TO app_user USING (EXISTS (SELECT 1 FROM gym_users gu WHERE gu.user_id = users.id));
--> statement-breakpoint
-- Least privilege: no DELETE anywhere, and UPDATE only on the columns that may change.
GRANT USAGE ON SCHEMA public TO app_user;
--> statement-breakpoint
GRANT SELECT (id, name, email) ON users TO app_user;
--> statement-breakpoint
GRANT SELECT ON gyms, gym_users, gym_subscriptions, audit_logs, gym_counters, members, plans, memberships, payments, attendance, follow_ups, membership_balances TO app_user;
--> statement-breakpoint
GRANT INSERT ON audit_logs, gym_counters, members, plans, memberships, payments, attendance, follow_ups TO app_user;
--> statement-breakpoint
GRANT UPDATE (name, logo_id, address, city, state, pincode, phone, gst_enabled, gstin, gst_rate_bp, member_code_prefix, duplicate_checkin_minutes, staff_can_override, last_activity_at) ON gyms TO app_user;
--> statement-breakpoint
GRANT UPDATE (last_value) ON gym_counters TO app_user;
--> statement-breakpoint
GRANT UPDATE (name, phone, email, photo_id, gender, date_of_birth, address, emergency_name, emergency_phone, joined_on, notes, archived_at) ON members TO app_user;
--> statement-breakpoint
GRANT UPDATE (name, duration_value, duration_unit, price_paise, joining_fee_paise, is_active) ON plans TO app_user;
--> statement-breakpoint
GRANT UPDATE (due_date, cancelled_at, cancelled_by, cancel_reason) ON memberships TO app_user;
--> statement-breakpoint
-- Close Supabase's public API roles, when they exist.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
