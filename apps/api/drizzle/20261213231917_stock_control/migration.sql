CREATE TABLE "inventory_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"quantity_delta" numeric(19,4) NOT NULL,
	"reason" text NOT NULL,
	"count_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_adjustments_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "inventory_adjustments_nonzero" CHECK ("quantity_delta" <> 0)
);
--> statement-breakpoint
CREATE TABLE "stock_count_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"count_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"counted_quantity" numeric(19,4) NOT NULL,
	"expected_quantity" numeric(19,4) NOT NULL,
	"variance_quantity" numeric(19,4) NOT NULL,
	CONSTRAINT "stock_count_lines_item_unique" UNIQUE("count_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "stock_counts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"note" text,
	"shift_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_counts_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "stock_counts_tenant_id_id_unique" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE INDEX "stock_count_lines_count_idx" ON "stock_count_lines" ("tenant_id","count_id");--> statement-breakpoint
CREATE INDEX "stock_counts_list_idx" ON "stock_counts" ("tenant_id","created_at","id");--> statement-breakpoint
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_count_fk" FOREIGN KEY ("tenant_id","count_id") REFERENCES "stock_counts"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_count_fk" FOREIGN KEY ("tenant_id","count_id") REFERENCES "stock_counts"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.stock_counts', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.stock_count_lines', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.inventory_adjustments', false);
