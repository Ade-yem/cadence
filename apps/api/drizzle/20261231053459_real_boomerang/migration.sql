CREATE TABLE "subscription_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"reminder_key" varchar(50) NOT NULL,
	"status" varchar(20) DEFAULT 'FAILED' NOT NULL,
	"sent_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_reminders_unique" UNIQUE("subscription_id","period_end","reminder_key")
);
--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD COLUMN "provider" varchar(30) DEFAULT 'CROSSPOINT' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD COLUMN "provider_ref" varchar(120);--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD COLUMN "idempotency_key" varchar(255);--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD COLUMN "payment_link" text;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "anchor_day" integer;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "scheduled_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "suspended_reason" varchar(50);--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "restriction_delayed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "canceled_by_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "has_used_trial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "subscription_reminders_tenant_idx" ON "subscription_reminders" ("tenant_id");--> statement-breakpoint
ALTER TABLE "subscription_reminders" ADD CONSTRAINT "subscription_reminders_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "subscription_reminders" ADD CONSTRAINT "subscription_reminders_XdxjPbAmpzqH_fkey" FOREIGN KEY ("subscription_id") REFERENCES "tenant_subscriptions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_XAm3KS5NRQzQ_fkey" FOREIGN KEY ("scheduled_plan_id") REFERENCES "subscription_plans"("id") ON DELETE SET NULL;--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.subscription_reminders', false);
