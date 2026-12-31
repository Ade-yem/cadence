CREATE TABLE "purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19,4) NOT NULL,
	"expected_unit_cost" numeric(19,4) NOT NULL,
	CONSTRAINT "purchase_order_lines_item_unique" UNIQUE("purchase_order_id","item_id"),
	CONSTRAINT "purchase_order_lines_qty_check" CHECK ("quantity" > 0),
	CONSTRAINT "purchase_order_lines_cost_check" CHECK ("expected_unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'OPEN' NOT NULL,
	"expected_on" date,
	"notes" text,
	"currency" varchar(3) NOT NULL,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_membership_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_number_unique" UNIQUE("tenant_id","number"),
	CONSTRAINT "purchase_orders_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "purchase_orders_status_check" CHECK ("status" IN ('OPEN', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'))
);
--> statement-breakpoint
ALTER TABLE "procurement_receipts" ADD COLUMN "purchase_order_id" uuid;--> statement-breakpoint
CREATE INDEX "purchase_order_lines_po_idx" ON "purchase_order_lines" ("tenant_id","purchase_order_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_list_idx" ON "purchase_orders" ("tenant_id","created_at","id");--> statement-breakpoint
ALTER TABLE "procurement_receipts" ADD CONSTRAINT "procurement_receipts_po_fk" FOREIGN KEY ("tenant_id","purchase_order_id") REFERENCES "purchase_orders"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_po_fk" FOREIGN KEY ("tenant_id","purchase_order_id") REFERENCES "purchase_orders"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_fk" FOREIGN KEY ("tenant_id","supplier_id") REFERENCES "suppliers"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.purchase_orders', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.purchase_order_lines', true);