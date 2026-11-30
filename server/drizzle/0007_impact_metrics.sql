CREATE TABLE "wage"."events" (
	"id" text PRIMARY KEY NOT NULL,
	"partner_id" text,
	"user_id" text,
	"event" text NOT NULL,
	"props" jsonb NOT NULL,
	"at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."kpi_baselines" (
	"scope" text NOT NULL,
	"kpi_key" text NOT NULL,
	"value" double precision NOT NULL,
	"source" text NOT NULL,
	"sample" boolean NOT NULL,
	"set_by" text NOT NULL,
	"set_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."kpi_snapshots" (
	"scope" text NOT NULL,
	"kpi_key" text NOT NULL,
	"period" text NOT NULL,
	"value" double precision,
	"trace" jsonb NOT NULL,
	"calculated_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "events_event_at_index" ON "wage"."events" USING btree ("event","at");--> statement-breakpoint
CREATE INDEX "events_partner_id_index" ON "wage"."events" USING btree ("partner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "kpi_baselines_scope_kpi_key_index" ON "wage"."kpi_baselines" USING btree ("scope","kpi_key");--> statement-breakpoint
CREATE UNIQUE INDEX "kpi_snapshots_scope_kpi_key_period_index" ON "wage"."kpi_snapshots" USING btree ("scope","kpi_key","period");