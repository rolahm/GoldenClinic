ALTER TABLE "clinician_profiles" ADD COLUMN "color" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Everyone already treating gets a color of their own, in palette order.
UPDATE "clinician_profiles" AS p
SET "color" = (ARRAY['teal','violet','rose','amber','sky','green','coral','slate'])[1 + ((r.n - 1) % 8)]
FROM (SELECT "membership_id", row_number() OVER (ORDER BY "membership_id") AS n FROM "clinician_profiles") AS r
WHERE r."membership_id" = p."membership_id";
