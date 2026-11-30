CREATE TABLE "wage"."action_plans" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"facility_id" text NOT NULL,
	"report_id" text,
	"title" text NOT NULL,
	"status" text NOT NULL,
	"target_date" text NOT NULL,
	"steps" jsonb NOT NULL,
	"notes" text,
	"created_by" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD COLUMN "review_comment" text;--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD COLUMN "reviewed_at" text;--> statement-breakpoint
ALTER TABLE "wage"."action_plans" ADD CONSTRAINT "action_plans_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "wage"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."action_plans" ADD CONSTRAINT "action_plans_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "wage"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_plans_supplier_id_index" ON "wage"."action_plans" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "action_plans_facility_id_index" ON "wage"."action_plans" USING btree ("facility_id");