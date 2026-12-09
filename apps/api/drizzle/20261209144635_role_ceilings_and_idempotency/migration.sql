ALTER TABLE "idempotency_records" DROP CONSTRAINT "idempotency_tenant_key_unique";--> statement-breakpoint
ALTER TABLE "tenant_roles" ADD COLUMN "base_role_key" varchar(50);--> statement-breakpoint
ALTER TABLE "tenant_roles" ADD COLUMN "permissions_customized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "idempotency_records" ADD COLUMN "actor_auth_user_id" varchar(255) NOT NULL;--> statement-breakpoint
ALTER TABLE "idempotency_records" ADD COLUMN "generation" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_roles" ALTER COLUMN "code" SET DATA TYPE varchar(100) USING "code"::varchar(100);--> statement-breakpoint
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_tenant_actor_key_unique" UNIQUE("tenant_id","actor_auth_user_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "tenant_roles" ADD CONSTRAINT "tenant_roles_base_role_key_check" CHECK ("base_role_key" IN ('OWNER', 'MANAGER', 'RECEPTIONIST', 'PRODUCTION_SUPERVISOR', 'DISPATCH_OFFICER'));