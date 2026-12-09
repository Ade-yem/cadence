DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cadence_app') THEN
    RAISE EXCEPTION 'Role cadence_app does not exist. Provision cadence_app before running this migration.';
  END IF;
END $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO cadence_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO cadence_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.auth_get_user_memberships(p_auth_user_id text)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  role_key varchar(100),
  status public.membership_status
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_auth_user_id IS NULL OR length(pg_catalog.btrim(p_auth_user_id)) = 0 THEN
    RAISE EXCEPTION 'p_auth_user_id must be non-empty' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT tm.id, tm.tenant_id, tm.role_key, tm.status
  FROM public.tenant_memberships tm
  WHERE tm.auth_user_id = p_auth_user_id
  ORDER BY tm.created_at ASC, tm.id ASC;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_get_user_memberships(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_get_user_memberships(text) TO cadence_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.webhook_resolve_tenant_by_tx_ref(p_tx_ref text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_tenant_id uuid;
BEGIN
  IF p_tx_ref IS NULL OR length(pg_catalog.btrim(p_tx_ref)) = 0 THEN
    RAISE EXCEPTION 'p_tx_ref must be non-empty' USING ERRCODE = '22023';
  END IF;

  SELECT si.tenant_id INTO v_tenant_id
  FROM public.subscription_invoices si
  WHERE si.tx_ref = p_tx_ref
  LIMIT 1;

  RETURN v_tenant_id;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.webhook_resolve_tenant_by_tx_ref(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.webhook_resolve_tenant_by_tx_ref(text) TO cadence_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.is_business_name_available(p_name text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_name text;
BEGIN
  v_name := lower(pg_catalog.btrim(COALESCE(p_name, '')));
  IF length(v_name) = 0 THEN
    RETURN false;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE lower(pg_catalog.btrim(t.name)) = v_name
  );
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.is_business_name_available(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.is_business_name_available(text) TO cadence_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.onboard_create_tenant(
  p_name text,
  p_settings jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_name text;
  v_tenant_id uuid;
BEGIN
  v_name := pg_catalog.btrim(COALESCE(p_name, ''));
  IF length(v_name) = 0 OR length(v_name) > 160 THEN
    RAISE EXCEPTION 'Tenant name must be 1-160 characters' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE lower(pg_catalog.btrim(t.name)) = lower(v_name)
  ) THEN
    RAISE EXCEPTION 'BUSINESS_NAME_TAKEN' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.tenants (
    name,
    status,
    subscription_tier,
    subscription_status,
    default_currency,
    settings
  )
  VALUES (
    v_name,
    'ACTIVE',
    'STANDARD',
    'ACTIVE',
    'USD',
    COALESCE(p_settings, '{}'::jsonb)
  )
  RETURNING id INTO v_tenant_id;

  RETURN v_tenant_id;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.onboard_create_tenant(text, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.onboard_create_tenant(text, jsonb) TO cadence_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only: % is forbidden', TG_OP
    USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.prevent_audit_mutation() FROM PUBLIC;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.cadence_protect_tenant_table(
  tbl regclass,
  append_only boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  EXECUTE pg_catalog.format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO cadence_app', tbl);
  EXECUTE pg_catalog.format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE pg_catalog.format('DROP POLICY IF EXISTS tenant_isolation_policy ON %s', tbl);
  EXECUTE pg_catalog.format('DROP POLICY IF EXISTS tenant_select_policy ON %s', tbl);
  EXECUTE pg_catalog.format('DROP POLICY IF EXISTS tenant_insert_policy ON %s', tbl);

  IF append_only THEN
    EXECUTE pg_catalog.format('REVOKE UPDATE, DELETE, TRUNCATE ON TABLE %s FROM cadence_app', tbl);
    EXECUTE pg_catalog.format(
      'CREATE POLICY tenant_select_policy ON %s FOR SELECT TO cadence_app USING (tenant_id = NULLIF(pg_catalog.current_setting(''app.current_tenant_id'', true), '''')::uuid)',
      tbl
    );
    EXECUTE pg_catalog.format(
      'CREATE POLICY tenant_insert_policy ON %s FOR INSERT TO cadence_app WITH CHECK (tenant_id = NULLIF(pg_catalog.current_setting(''app.current_tenant_id'', true), '''')::uuid)',
      tbl
    );
    EXECUTE pg_catalog.format('DROP TRIGGER IF EXISTS prevent_mutation_row_trigger ON %s', tbl);
    EXECUTE pg_catalog.format(
      'CREATE TRIGGER prevent_mutation_row_trigger BEFORE UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation()',
      tbl
    );
    EXECUTE pg_catalog.format('DROP TRIGGER IF EXISTS prevent_mutation_truncate_trigger ON %s', tbl);
    EXECUTE pg_catalog.format(
      'CREATE TRIGGER prevent_mutation_truncate_trigger BEFORE TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_audit_mutation()',
      tbl
    );
  ELSE
    EXECUTE pg_catalog.format(
      'CREATE POLICY tenant_isolation_policy ON %s FOR ALL TO cadence_app USING (tenant_id = NULLIF(pg_catalog.current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(pg_catalog.current_setting(''app.current_tenant_id'', true), '''')::uuid)',
      tbl
    );
  END IF;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.cadence_protect_tenant_table(regclass, boolean) FROM PUBLIC;--> statement-breakpoint

ALTER TABLE "public"."audit_events" DROP CONSTRAINT IF EXISTS "audit_events_tenant_id_tenants_id_fkey";--> statement-breakpoint
ALTER TABLE "public"."audit_events" ADD CONSTRAINT "audit_events_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint

REVOKE ALL ON TABLE "public"."tenants" FROM cadence_app;--> statement-breakpoint
GRANT SELECT, UPDATE ON TABLE "public"."tenants" TO cadence_app;--> statement-breakpoint
ALTER TABLE "public"."tenants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_self_isolation_policy ON "public"."tenants";--> statement-breakpoint
CREATE POLICY tenant_self_isolation_policy ON "public"."tenants" FOR ALL TO cadence_app USING (id = NULLIF(pg_catalog.current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK (id = NULLIF(pg_catalog.current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

SELECT public.cadence_protect_tenant_table('public.branches', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.departments', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.tenant_memberships', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.membership_branches', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.membership_departments', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.tenant_roles', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.role_permissions', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.role_departments', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.catalog_items', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.suppliers', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.customers', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.audit_events', true);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.idempotency_records', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.tenant_subscriptions', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.subscription_invoices', false);--> statement-breakpoint

REVOKE ALL ON TABLE "public"."subscription_plans" FROM cadence_app;--> statement-breakpoint
GRANT SELECT ON TABLE "public"."subscription_plans" TO cadence_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."payment_webhook_events" TO cadence_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."user" TO cadence_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."session" TO cadence_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."account" TO cadence_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."verification" TO cadence_app;
