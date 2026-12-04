ALTER TABLE "ledger_entries" ADD COLUMN "list_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "treatment_plan_items" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;