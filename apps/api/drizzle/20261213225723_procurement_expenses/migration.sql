CREATE TABLE "cash_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"category" varchar(30) NOT NULL,
	"amount" numeric(19,4) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"reason" text NOT NULL,
	"payee" varchar(160),
	"reference" varchar(100),
	"status" varchar(30) NOT NULL,
	"decided_by_membership_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"reverses_expense_id" uuid,
	"shift_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_expenses_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "cash_expenses_reverses_unique" UNIQUE("tenant_id","reverses_expense_id"),
	CONSTRAINT "cash_expenses_status_check" CHECK ("status" IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVERSED')),
	CONSTRAINT "cash_expenses_amount_check" CHECK (("amount" > 0 AND "reverses_expense_id" IS NULL) OR ("amount" < 0 AND "reverses_expense_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "procurement_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"receipt_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(19,4) NOT NULL,
	"unit_cost" numeric(19,4) NOT NULL,
	"line_total" numeric(19,4) NOT NULL,
	CONSTRAINT "procurement_receipt_lines_item_unique" UNIQUE("receipt_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "procurement_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"number" varchar(20) NOT NULL,
	"supplier_reference" varchar(100) NOT NULL,
	"received_on" date NOT NULL,
	"total_amount" numeric(19,4) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"status" varchar(20) DEFAULT 'POSTED' NOT NULL,
	"reverses_receipt_id" uuid,
	"reversal_reason" text,
	"notes" text,
	"shift_id" uuid,
	"created_by_membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "procurement_receipts_number_unique" UNIQUE("tenant_id","branch_id","number"),
	CONSTRAINT "procurement_receipts_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "procurement_receipts_reverses_unique" UNIQUE("tenant_id","reverses_receipt_id"),
	CONSTRAINT "procurement_receipts_status_check" CHECK ("status" IN ('POSTED', 'REVERSED'))
);
--> statement-breakpoint
CREATE INDEX "cash_expenses_list_idx" ON "cash_expenses" ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "procurement_receipt_lines_receipt_idx" ON "procurement_receipt_lines" ("tenant_id","receipt_id");--> statement-breakpoint
CREATE INDEX "procurement_receipts_list_idx" ON "procurement_receipts" ("tenant_id","created_at","id");--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "procurement_receipt_lines" ADD CONSTRAINT "procurement_receipt_lines_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "procurement_receipt_lines" ADD CONSTRAINT "procurement_receipt_lines_receipt_fk" FOREIGN KEY ("tenant_id","receipt_id") REFERENCES "procurement_receipts"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "procurement_receipt_lines" ADD CONSTRAINT "procurement_receipt_lines_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "procurement_receipts" ADD CONSTRAINT "procurement_receipts_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "procurement_receipts" ADD CONSTRAINT "procurement_receipts_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "procurement_receipts" ADD CONSTRAINT "procurement_receipts_supplier_fk" FOREIGN KEY ("tenant_id","supplier_id") REFERENCES "suppliers"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.procurement_receipts', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.procurement_receipt_lines', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.cash_expenses', false);
