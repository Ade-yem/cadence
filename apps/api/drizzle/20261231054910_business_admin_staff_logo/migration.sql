CREATE TABLE "tenant_logos" (
	"tenant_id" uuid PRIMARY KEY,
	"content_type" varchar(50) NOT NULL,
	"bytes" bytea NOT NULL,
	"sha256" char(64) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "last_sign_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
SELECT public.cadence_protect_tenant_table('public.tenant_logos', false);
