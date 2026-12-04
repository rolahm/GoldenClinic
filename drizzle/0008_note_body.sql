ALTER TABLE "clinical_notes" ADD COLUMN "body" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "clinical_notes" SET "body" = concat_ws(E'\n', nullif("subjective", ''), nullif("objective", ''), nullif("assessment", ''), nullif("plan", '')) WHERE "body" = '';
