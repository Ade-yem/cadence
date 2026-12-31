CREATE TABLE "customer_ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"entry_type" varchar(20) NOT NULL,
	"amount" numeric(19,4) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"payment_id" uuid,
	"order_id" uuid,
	"reverses_entry_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_ledger_entries_type_check" CHECK ("entry_type" IN ('DEBT_CHARGE', 'REPAYMENT', 'REVERSAL'))
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19,4) NOT NULL,
	"unit_price" numeric(19,4) NOT NULL,
	"line_total" numeric(19,4) NOT NULL,
	CONSTRAINT "order_items_item_unique" UNIQUE("order_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"customer_id" uuid,
	"number" varchar(20) NOT NULL,
	"status" varchar(40) DEFAULT 'PENDING_SETTLEMENT' NOT NULL,
	"payment_status" varchar(30) DEFAULT 'UNPAID' NOT NULL,
	"currency" varchar(3) NOT NULL,
	"total_amount" numeric(19,4) NOT NULL,
	"dispatch_department_id" uuid,
	"pushed_at" timestamp with time zone,
	"pushed_by_membership_id" uuid,
	"fulfilled_at" timestamp with time zone,
	"fulfilled_by_membership_id" uuid,
	"fulfilled_device_id" varchar(100),
	"cancelled_at" timestamp with time zone,
	"cancelled_by_membership_id" uuid,
	"cancel_reason" text,
	"shift_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "orders_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "orders_status_check" CHECK ("status" IN ('PENDING_SETTLEMENT', 'PAID_PENDING_DISPATCH', 'CREDIT_APPROVED_PENDING_DISPATCH', 'PUSHED', 'FULFILLED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"order_id" uuid,
	"customer_id" uuid,
	"purpose" varchar(20) NOT NULL,
	"tender_type" varchar(10) NOT NULL,
	"amount" numeric(19,4) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"bank_reference" varchar(100),
	"reverses_payment_id" uuid,
	"shift_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_reverses_unique" UNIQUE("tenant_id","reverses_payment_id"),
	CONSTRAINT "payments_purpose_check" CHECK ("purpose" IN ('ORDER_TENDER', 'DEBT_REPAYMENT')),
	CONSTRAINT "payments_tender_check" CHECK ("tender_type" IN ('CASH', 'TRANSFER', 'DEBT')),
	CONSTRAINT "payments_amount_check" CHECK (("amount" > 0 AND "reverses_payment_id" IS NULL) OR ("amount" < 0 AND "reverses_payment_id" IS NOT NULL)),
	CONSTRAINT "payments_transfer_reference_check" CHECK ("tender_type" <> 'TRANSFER' OR "bank_reference" IS NOT NULL),
	CONSTRAINT "payments_debt_check" CHECK ("tender_type" <> 'DEBT' OR ("customer_id" IS NOT NULL AND "purpose" = 'ORDER_TENDER'))
);
--> statement-breakpoint
CREATE INDEX "customer_ledger_entries_customer_idx" ON "customer_ledger_entries" ("tenant_id","customer_id","created_at","id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" ("tenant_id","order_id");--> statement-breakpoint
CREATE INDEX "orders_list_idx" ON "orders" ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "orders_queue_idx" ON "orders" ("tenant_id","dispatch_department_id","status","pushed_at");--> statement-breakpoint
CREATE INDEX "payments_order_idx" ON "payments" ("tenant_id","order_id");--> statement-breakpoint
CREATE INDEX "payments_shift_idx" ON "payments" ("tenant_id","department_id","created_at");--> statement-breakpoint
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "customer_ledger_entries" ADD CONSTRAINT "customer_ledger_entries_customer_fk" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "customers"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "orders"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_fk" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "customers"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "orders"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_customer_fk" FOREIGN KEY ("tenant_id","customer_id") REFERENCES "customers"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.orders', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.order_items', false);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.payments', true);
--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.customer_ledger_entries', true);
