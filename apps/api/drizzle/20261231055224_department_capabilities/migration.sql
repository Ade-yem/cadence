ALTER TABLE "departments" ADD COLUMN "capabilities" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "requires_shift" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE "departments"
SET "capabilities" = CASE "type"
  WHEN 'RECEPTION' THEN ARRAY['take_orders', 'take_payments', 'sell_on_credit', 'record_repayments', 'record_cash_out', 'send_before_payment', 'add_customers']::text[]
  WHEN 'PRODUCTION' THEN ARRAY['record_batches', 'record_waste', 'send_to_dispatch']::text[]
  WHEN 'DISPATCH' THEN ARRAY['accept_stock', 'fulfil_orders', 'count_stock']::text[]
  WHEN 'STORE' THEN ARRAY['purchasing', 'stock_corrections', 'record_money', 'manage_catalogue']::text[]
  WHEN 'MANAGER' THEN ARRAY['purchasing', 'stock_corrections', 'record_money', 'manage_catalogue']::text[]
  ELSE '{}'::text[]
END;
