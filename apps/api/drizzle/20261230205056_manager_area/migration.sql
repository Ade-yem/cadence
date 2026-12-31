CREATE TABLE "cash_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"category" varchar(30) NOT NULL,
	"method" varchar(10) NOT NULL,
	"amount" numeric(19,4) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"reason" text NOT NULL,
	"payer" varchar(160),
	"reverses_receipt_id" uuid,
	"shift_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_receipts_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "cash_receipts_reverses_unique" UNIQUE("tenant_id","reverses_receipt_id"),
	CONSTRAINT "cash_receipts_method_check" CHECK ("method" IN ('CASH', 'TRANSFER')),
	CONSTRAINT "cash_receipts_amount_check" CHECK (("amount" > 0 AND "reverses_receipt_id" IS NULL) OR ("amount" < 0 AND "reverses_receipt_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "shift_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"slot" varchar(10) NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_by_membership_id" uuid,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "shift_assignments_slot_check" CHECK ("slot" IN ('MORNING', 'EVENING'))
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "reorder_level" numeric(19,4);--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "method" varchar(10) DEFAULT 'CASH' NOT NULL;--> statement-breakpoint
CREATE INDEX "cash_receipts_list_idx" ON "cash_receipts" ("tenant_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "shift_assignments_one_lead_idx" ON "shift_assignments" ("tenant_id","department_id","work_date","slot") WHERE "cancelled_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "shift_assignments_one_place_idx" ON "shift_assignments" ("tenant_id","membership_id","work_date","slot") WHERE "cancelled_at" IS NULL;--> statement-breakpoint
ALTER TABLE "cash_receipts" ADD CONSTRAINT "cash_receipts_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "cash_receipts" ADD CONSTRAINT "cash_receipts_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_membership_fk" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "tenant_memberships"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_reorder_level_check" CHECK ("reorder_level" >= 0);--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_method_check" CHECK ("method" = 'CASH' OR ("method" = 'TRANSFER' AND "kind" = 'SPENDING'));--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.cash_receipts', true);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.shift_assignments', false);
