ALTER TABLE "cash_expenses" ADD COLUMN "kind" varchar(12) DEFAULT 'SPENDING' NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "recipient_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "received_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_kind_check" CHECK ("kind" IN ('SPENDING', 'HANDOVER'));--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_recipient_check" CHECK ("recipient_membership_id" IS NULL OR "kind" = 'HANDOVER');