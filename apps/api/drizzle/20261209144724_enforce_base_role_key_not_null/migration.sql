DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "tenant_roles" WHERE "base_role_key" IS NULL) THEN
    RAISE EXCEPTION 'Run db:backfill-role-ceilings before this migration';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "tenant_roles" ALTER COLUMN "base_role_key" SET NOT NULL;
