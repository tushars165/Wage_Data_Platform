CREATE TABLE "wage"."reminder_log" (
	"key" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"sent_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wage"."reminder_log" ADD CONSTRAINT "reminder_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "wage"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminder_log_user_id_index" ON "wage"."reminder_log" USING btree ("user_id");