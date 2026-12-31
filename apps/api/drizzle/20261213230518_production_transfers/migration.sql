CREATE TABLE "incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"type" varchar(40) NOT NULL,
	"severity" varchar(10) NOT NULL,
	"subject_type" varchar(40) NOT NULL,
	"subject_id" uuid NOT NULL,
	"summary" jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'OPEN' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "production_batch_materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19,4) NOT NULL,
	CONSTRAINT "production_batch_materials_item_unique" UNIQUE("batch_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "production_batch_outputs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19,4) NOT NULL,
	"expected_quantity" numeric(19,4),
	"yield_variance" numeric(19,4),
	"yield_variance_percent" numeric(19,4),
	CONSTRAINT "production_batch_outputs_item_unique" UNIQUE("batch_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "production_batch_waste" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19,4) NOT NULL,
	"reason" varchar(30) NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "production_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"source_department_id" uuid NOT NULL,
	"destination_department_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'POSTED' NOT NULL,
	"notes" text,
	"reversal_reason" text,
	"shift_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "production_batches_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "production_batches_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "production_batches_status_check" CHECK ("status" IN ('POSTED', 'REVERSED'))
);
--> statement-breakpoint
CREATE TABLE "stock_transfer_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"transfer_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"submitted_quantity" numeric(19,4) NOT NULL,
	"accepted_quantity" numeric(19,4),
	"discrepancy_quantity" numeric(19,4),
	CONSTRAINT "stock_transfer_lines_item_unique" UNIQUE("transfer_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "stock_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"source_department_id" uuid NOT NULL,
	"destination_department_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"status" varchar(30) DEFAULT 'PENDING' NOT NULL,
	"locked_count" jsonb,
	"discrepancy_reason" text,
	"accepted_by_membership_id" uuid,
	"accepted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_transfers_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "stock_transfers_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "stock_transfers_batch_unique" UNIQUE("tenant_id","batch_id"),
	CONSTRAINT "stock_transfers_status_check" CHECK ("status" IN ('PENDING', 'ACCEPTED', 'ACCEPTED_WITH_DISCREPANCY', 'CANCELLED'))
);
--> statement-breakpoint
CREATE INDEX "incidents_list_idx" ON "incidents" ("tenant_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "production_batch_waste_batch_idx" ON "production_batch_waste" ("tenant_id","batch_id");--> statement-breakpoint
CREATE INDEX "production_batches_list_idx" ON "production_batches" ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "stock_transfer_lines_transfer_idx" ON "stock_transfer_lines" ("tenant_id","transfer_id");--> statement-breakpoint
CREATE INDEX "stock_transfers_pending_idx" ON "stock_transfers" ("tenant_id","destination_department_id") WHERE "status" = 'PENDING';--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batch_materials" ADD CONSTRAINT "production_batch_materials_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "production_batch_materials" ADD CONSTRAINT "production_batch_materials_batch_fk" FOREIGN KEY ("tenant_id","batch_id") REFERENCES "production_batches"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batch_materials" ADD CONSTRAINT "production_batch_materials_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batch_outputs" ADD CONSTRAINT "production_batch_outputs_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "production_batch_outputs" ADD CONSTRAINT "production_batch_outputs_batch_fk" FOREIGN KEY ("tenant_id","batch_id") REFERENCES "production_batches"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batch_outputs" ADD CONSTRAINT "production_batch_outputs_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batch_waste" ADD CONSTRAINT "production_batch_waste_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "production_batch_waste" ADD CONSTRAINT "production_batch_waste_batch_fk" FOREIGN KEY ("tenant_id","batch_id") REFERENCES "production_batches"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batch_waste" ADD CONSTRAINT "production_batch_waste_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "production_batches" ADD CONSTRAINT "production_batches_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "production_batches" ADD CONSTRAINT "production_batches_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_transfer_fk" FOREIGN KEY ("tenant_id","transfer_id") REFERENCES "stock_transfers"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_batch_fk" FOREIGN KEY ("tenant_id","batch_id") REFERENCES "production_batches"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_destination_fk" FOREIGN KEY ("tenant_id","destination_department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.production_batches', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.production_batch_materials', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.production_batch_outputs', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.production_batch_waste', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.stock_transfers', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.stock_transfer_lines', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.incidents', false);
