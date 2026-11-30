CREATE SCHEMA IF NOT EXISTS "wage";
--> statement-breakpoint
CREATE TABLE "wage"."activity_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"summary" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."facilities" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL,
	"region" text NOT NULL,
	"address" text NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."methodology_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"methodology_id" text NOT NULL,
	"version" text NOT NULL,
	"status" text NOT NULL,
	"near_band_percent" double precision NOT NULL,
	"in_kind_cap_percent" double precision NOT NULL,
	"notes" text NOT NULL,
	"based_on_version" text,
	"created_by" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	"published_by" text,
	"published_at" text
);
--> statement-breakpoint
CREATE TABLE "wage"."organizations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."partners" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."password_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"purpose" text NOT NULL,
	"created_at" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text
);
--> statement-breakpoint
CREATE TABLE "wage"."regional_benchmarks" (
	"id" text PRIMARY KEY NOT NULL,
	"country" text NOT NULL,
	"region" text NOT NULL,
	"currency" text NOT NULL,
	"monthly_living_wage" numeric(14, 2) NOT NULL,
	"effective_from" text NOT NULL,
	"effective_to" text,
	"source" text NOT NULL,
	"notes" text,
	"origin" text,
	"illustrative" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."reporting_assignments" (
	"id" text PRIMARY KEY NOT NULL,
	"facility_id" text NOT NULL,
	"cycle_id" text NOT NULL,
	"assigned_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."reporting_cycles" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"year" integer NOT NULL,
	"period" text NOT NULL,
	"start_date" text NOT NULL,
	"due_date" text NOT NULL,
	"status" text NOT NULL,
	"template_version" text
);
--> statement-breakpoint
CREATE TABLE "wage"."role_permissions" (
	"role" text PRIMARY KEY NOT NULL,
	"permissions" text[] NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" text NOT NULL,
	"expires_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."suppliers" (
	"id" text PRIMARY KEY NOT NULL,
	"partner_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL,
	"operating_model" text NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."supporting_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"report_id" text NOT NULL,
	"category" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"added_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wage"."template_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"status" text NOT NULL,
	"name" text NOT NULL,
	"notes" text NOT NULL,
	"categories" jsonb NOT NULL,
	"sections" jsonb NOT NULL,
	"measures" jsonb NOT NULL,
	"documents" jsonb,
	"based_on_version" text,
	"created_by" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	"published_by" text,
	"published_at" text
);
--> statement-breakpoint
CREATE TABLE "wage"."users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"organization_id" text,
	"partner_id" text,
	"supplier_id" text,
	"permitted_facility_ids" text[] DEFAULT '{}' NOT NULL,
	"active" boolean,
	"password_hash" text
);
--> statement-breakpoint
CREATE TABLE "wage"."wage_assessments" (
	"id" text PRIMARY KEY NOT NULL,
	"report_id" text NOT NULL,
	"gross_wage" numeric(14, 2) NOT NULL,
	"net_wage" numeric(14, 2) NOT NULL,
	"benchmark_id" text NOT NULL,
	"gap_amount" numeric(14, 2) NOT NULL,
	"gap_percent" double precision NOT NULL,
	"status" text NOT NULL,
	"illustrative" boolean NOT NULL,
	"benchmark_match" text,
	"benchmark_amount" numeric(14, 2),
	"benchmark_currency" text,
	"methodology_id" text,
	"methodology_version" text,
	"counted_wage" numeric(14, 2),
	"in_kind_counted" numeric(14, 2),
	"in_kind_cap" numeric(14, 2)
);
--> statement-breakpoint
CREATE TABLE "wage"."wage_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"assignment_id" text NOT NULL,
	"supplier_id" text NOT NULL,
	"facility_id" text NOT NULL,
	"cycle_id" text NOT NULL,
	"status" text NOT NULL,
	"updated_at" text NOT NULL,
	"submitted_at" text,
	"worker_categories" jsonb NOT NULL,
	"wage_components" jsonb NOT NULL,
	"measure_values" jsonb,
	"catalogue_version" text
);
--> statement-breakpoint
ALTER TABLE "wage"."facilities" ADD CONSTRAINT "facilities_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "wage"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."partners" ADD CONSTRAINT "partners_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "wage"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."password_tokens" ADD CONSTRAINT "password_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "wage"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."reporting_assignments" ADD CONSTRAINT "reporting_assignments_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "wage"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."reporting_assignments" ADD CONSTRAINT "reporting_assignments_cycle_id_reporting_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "wage"."reporting_cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "wage"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."suppliers" ADD CONSTRAINT "suppliers_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "wage"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."suppliers" ADD CONSTRAINT "suppliers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "wage"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."users" ADD CONSTRAINT "users_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "wage"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."users" ADD CONSTRAINT "users_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "wage"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."users" ADD CONSTRAINT "users_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "wage"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."wage_assessments" ADD CONSTRAINT "wage_assessments_report_id_wage_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "wage"."wage_reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD CONSTRAINT "wage_reports_assignment_id_reporting_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "wage"."reporting_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD CONSTRAINT "wage_reports_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "wage"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD CONSTRAINT "wage_reports_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "wage"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wage"."wage_reports" ADD CONSTRAINT "wage_reports_cycle_id_reporting_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "wage"."reporting_cycles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_logs_created_at_index" ON "wage"."activity_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "facilities_supplier_id_index" ON "wage"."facilities" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "password_tokens_user_id_index" ON "wage"."password_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "regional_benchmarks_country_region_index" ON "wage"."regional_benchmarks" USING btree ("country","region");--> statement-breakpoint
CREATE INDEX "reporting_assignments_facility_id_index" ON "wage"."reporting_assignments" USING btree ("facility_id");--> statement-breakpoint
CREATE INDEX "reporting_assignments_cycle_id_index" ON "wage"."reporting_assignments" USING btree ("cycle_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "wage"."sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "suppliers_partner_id_index" ON "wage"."suppliers" USING btree ("partner_id");--> statement-breakpoint
CREATE INDEX "suppliers_organization_id_index" ON "wage"."suppliers" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "supporting_documents_report_id_index" ON "wage"."supporting_documents" USING btree ("report_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_idx" ON "wage"."users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "wage_assessments_report_id_index" ON "wage"."wage_assessments" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "wage_reports_supplier_id_index" ON "wage"."wage_reports" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "wage_reports_facility_id_index" ON "wage"."wage_reports" USING btree ("facility_id");--> statement-breakpoint
CREATE INDEX "wage_reports_cycle_id_index" ON "wage"."wage_reports" USING btree ("cycle_id");