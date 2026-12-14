CREATE TABLE "document_sequences" (
	"tenant_id" uuid,
	"branch_id" uuid,
	"kind" varchar(3),
	"next_value" integer NOT NULL,
	CONSTRAINT "document_sequences_pk" PRIMARY KEY("tenant_id","branch_id","kind")
);
--> statement-breakpoint
CREATE TABLE "inventory_balances" (
	"tenant_id" uuid,
	"department_id" uuid,
	"item_id" uuid,
	"quantity" numeric(19,4) DEFAULT '0' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_balances_pk" PRIMARY KEY("tenant_id","department_id","item_id"),
	CONSTRAINT "inventory_balances_nonnegative" CHECK ("quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"uom" varchar(50) NOT NULL,
	"quantity_delta" numeric(19,4) NOT NULL,
	"movement_type" varchar(40) NOT NULL,
	"source_type" varchar(40) NOT NULL,
	"source_id" uuid NOT NULL,
	"source_line_id" uuid NOT NULL,
	"reverses_movement_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"shift_id" uuid,
	"client_timestamp" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_source_unique" UNIQUE("tenant_id","source_type","source_line_id","movement_type"),
	CONSTRAINT "inventory_movements_nonzero" CHECK ("quantity_delta" <> 0)
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ALTER COLUMN "currency" SET DEFAULT 'NGN';--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "currency" SET DEFAULT 'NGN';--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_tenant_id_id_unique" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_id_unique" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_tenant_id_id_unique" UNIQUE("tenant_id","id");--> statement-breakpoint
CREATE INDEX "inventory_movements_location_idx" ON "inventory_movements" ("tenant_id","department_id","item_id","created_at","id");--> statement-breakpoint
CREATE INDEX "inventory_movements_history_idx" ON "inventory_movements" ("tenant_id","created_at","id");--> statement-breakpoint
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.inventory_movements', true);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.inventory_balances', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.document_sequences', false);

--> statement-breakpoint
-- New businesses default to the naira. CREATE OR REPLACE keeps the existing grants.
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
    'NGN',
    COALESCE(p_settings, '{}'::jsonb)
  )
  RETURNING id INTO v_tenant_id;

  RETURN v_tenant_id;
END;
$$;
