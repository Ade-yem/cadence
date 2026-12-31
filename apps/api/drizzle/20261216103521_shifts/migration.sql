CREATE TABLE "handover_signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"role" varchar(16) NOT NULL,
	"decision" varchar(20) NOT NULL,
	"comment" text,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "handover_signatures_role_check" CHECK ("role" IN ('OUTGOING', 'INCOMING')),
	CONSTRAINT "handover_signatures_decision_check" CHECK ("decision" IN ('SUBMITTED', 'CO_SIGNED', 'DISPUTED'))
);
--> statement-breakpoint
CREATE TABLE "shift_counts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"phase" varchar(16) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"item_id" uuid,
	"counted" numeric(19,4) NOT NULL,
	"currency" varchar(3),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shift_counts_phase_check" CHECK ("phase" IN ('OPENING', 'CLOSING')),
	CONSTRAINT "shift_counts_kind_check" CHECK ("kind" IN ('CASH', 'ITEM')),
	CONSTRAINT "shift_counts_non_neg_check" CHECK ("counted" >= 0)
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"status" varchar(30) DEFAULT 'OPEN' NOT NULL,
	"opened_by_membership_id" uuid NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sealed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "shifts_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "shifts_status_check" CHECK ("status" IN ('OPEN', 'DRAFT_HANDOVER', 'AWAITING_INCOMING_SIGNOFF', 'SEALED', 'DISPUTED'))
);
--> statement-breakpoint
CREATE INDEX "handover_signatures_shift_idx" ON "handover_signatures" ("tenant_id","shift_id");--> statement-breakpoint
CREATE INDEX "shift_counts_shift_idx" ON "shift_counts" ("tenant_id","shift_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shifts_one_live_idx" ON "shifts" ("tenant_id","department_id") WHERE "status" <> 'SEALED';--> statement-breakpoint
CREATE INDEX "shifts_dept_idx" ON "shifts" ("tenant_id","department_id","opened_at");--> statement-breakpoint
ALTER TABLE "handover_signatures" ADD CONSTRAINT "handover_signatures_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "handover_signatures" ADD CONSTRAINT "handover_signatures_shift_fk" FOREIGN KEY ("tenant_id","shift_id") REFERENCES "shifts"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "shift_counts" ADD CONSTRAINT "shift_counts_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "shift_counts" ADD CONSTRAINT "shift_counts_shift_fk" FOREIGN KEY ("tenant_id","shift_id") REFERENCES "shifts"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "shift_counts" ADD CONSTRAINT "shift_counts_item_fk" FOREIGN KEY ("tenant_id","item_id") REFERENCES "catalog_items"("tenant_id","id");--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_department_fk" FOREIGN KEY ("tenant_id","department_id") REFERENCES "departments"("tenant_id","id");--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.shifts', false);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.shift_counts', true);--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.handover_signatures', true);