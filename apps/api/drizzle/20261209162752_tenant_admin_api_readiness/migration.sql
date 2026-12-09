CREATE TABLE "staff_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"display_name" varchar(160) NOT NULL,
	"role_key" varchar(100) NOT NULL,
	"branch_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"department_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"token_hash" char(64) NOT NULL CONSTRAINT "staff_invitations_token_hash_unique" UNIQUE,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"resend_count" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone,
	"invited_by_membership_id" uuid NOT NULL,
	"accepted_membership_id" uuid,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_invitations_status_check" CHECK ("status" IN ('PENDING', 'ACCEPTED', 'REVOKED'))
);
--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "contact_email" varchar(255);--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "contact_phone" varchar(50);--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "manager_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "contact_email" varchar(255);--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "contact_phone" varchar(50);--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "business_type" varchar(100);--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "registration_number" varchar(100);--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "max_departments" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "enabled_modules" text[] DEFAULT ARRAY['inventory','sales','orders','payments']::text[] NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_invitations_one_pending" ON "staff_invitations" ("tenant_id","email") WHERE "status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "staff_invitations_tenant_status_created_at_id_idx" ON "staff_invitations" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "tenant_memberships_tenant_status_created_at_id_idx" ON "tenant_memberships" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "tenant_roles_tenant_status_created_at_id_idx" ON "tenant_roles" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "audit_events_tenant_created_at_id_desc_idx" ON "audit_events" ("tenant_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "catalog_items_tenant_status_created_at_id_idx" ON "catalog_items" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "customers_tenant_status_created_at_id_idx" ON "customers" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "suppliers_tenant_status_created_at_id_idx" ON "suppliers" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "subscription_invoices_tenant_created_at_id_desc_idx" ON "subscription_invoices" ("tenant_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_role_fk" FOREIGN KEY ("tenant_id","role_key") REFERENCES "tenant_roles"("tenant_id","code");--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_invited_by_fk" FOREIGN KEY ("tenant_id","invited_by_membership_id") REFERENCES "tenant_memberships"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_accepted_by_fk" FOREIGN KEY ("tenant_id","accepted_membership_id") REFERENCES "tenant_memberships"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_status_check" CHECK ("status" IN ('ACTIVE', 'INACTIVE')) NOT VALID;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_status_check" CHECK ("status" IN ('ACTIVE', 'INACTIVE')) NOT VALID;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_status_check" CHECK ("status" IN ('ACTIVE', 'INACTIVE')) NOT VALID;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.catalog_items WHERE status NOT IN ('ACTIVE', 'INACTIVE')) THEN
    RAISE EXCEPTION 'Cannot validate catalog_items status constraint: invalid status rows exist';
  END IF;
  IF EXISTS (SELECT 1 FROM public.customers WHERE status NOT IN ('ACTIVE', 'INACTIVE')) THEN
    RAISE EXCEPTION 'Cannot validate customers status constraint: invalid status rows exist';
  END IF;
  IF EXISTS (SELECT 1 FROM public.suppliers WHERE status NOT IN ('ACTIVE', 'INACTIVE')) THEN
    RAISE EXCEPTION 'Cannot validate suppliers status constraint: invalid status rows exist';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "catalog_items" VALIDATE CONSTRAINT "catalog_items_status_check";--> statement-breakpoint
ALTER TABLE "customers" VALIDATE CONSTRAINT "customers_status_check";--> statement-breakpoint
ALTER TABLE "suppliers" VALIDATE CONSTRAINT "suppliers_status_check";--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_enabled_modules_check" CHECK ("enabled_modules" <@ ARRAY['inventory','sales','orders','procurement','production','payments','credits']::text[]);--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_manager_membership_fk" FOREIGN KEY ("tenant_id", "manager_membership_id") REFERENCES "tenant_memberships" ("tenant_id", "id") ON DELETE SET NULL ("manager_membership_id");--> statement-breakpoint
UPDATE "subscription_plans" SET "max_departments" = 3, "enabled_modules" = ARRAY['inventory','sales','orders','payments']::text[] WHERE "tier" = 'STARTER';--> statement-breakpoint
UPDATE "subscription_plans" SET "max_departments" = 15, "enabled_modules" = ARRAY['inventory','sales','orders','procurement','production','payments']::text[] WHERE "tier" = 'GROWTH';--> statement-breakpoint
UPDATE "subscription_plans" SET "max_departments" = 100, "enabled_modules" = ARRAY['inventory','sales','orders','procurement','production','payments','credits']::text[] WHERE "tier" = 'ENTERPRISE';--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.staff_invitations', false);--> statement-breakpoint
ALTER TABLE "staff_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.invitation_resolve_by_token_hash(p_hash text)
RETURNS TABLE(tenant_id uuid, invitation_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_hash IS NULL OR pg_catalog.length(pg_catalog.btrim(p_hash)) = 0 THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT si.tenant_id, si.id
  FROM public.staff_invitations si
  WHERE si.token_hash = p_hash
  LIMIT 1;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.invitation_resolve_by_token_hash(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.invitation_resolve_by_token_hash(text) TO cadence_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.auth_get_user_memberships_with_tenant(p_auth_user_id text)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  tenant_name varchar(160),
  role_key varchar(100),
  status public.membership_status
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_auth_user_id IS NULL OR pg_catalog.length(pg_catalog.btrim(p_auth_user_id)) = 0 THEN
    RAISE EXCEPTION 'p_auth_user_id must be non-empty' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT tm.id, tm.tenant_id, t.name, tm.role_key, tm.status
  FROM public.tenant_memberships tm
  INNER JOIN public.tenants t ON t.id = tm.tenant_id
  WHERE tm.auth_user_id = p_auth_user_id
  ORDER BY tm.created_at ASC, tm.id ASC;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.auth_get_user_memberships_with_tenant(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.auth_get_user_memberships_with_tenant(text) TO cadence_app;