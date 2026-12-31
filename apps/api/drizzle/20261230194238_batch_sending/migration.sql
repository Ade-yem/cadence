ALTER TABLE "production_batch_materials" ADD COLUMN "expected_left" numeric(19,4);--> statement-breakpoint
ALTER TABLE "production_batch_materials" ADD COLUMN "counted_left" numeric(19,4);--> statement-breakpoint
ALTER TABLE "production_batches" ADD COLUMN "difference_reason" text;--> statement-breakpoint
ALTER TABLE "production_batches" ADD COLUMN "reversed_by_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "production_batches" ADD COLUMN "reversed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stock_transfers" ADD COLUMN "sent_by_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "production_batches" ALTER COLUMN "destination_department_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "production_batch_materials" ADD CONSTRAINT "production_batch_materials_left_check" CHECK (("expected_left" IS NULL) = ("counted_left" IS NULL) AND COALESCE("counted_left", 0) >= 0);