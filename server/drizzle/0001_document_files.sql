CREATE TABLE "wage"."document_files" (
	"key" text PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL,
	"size_bytes" integer NOT NULL,
	"stored_at" text NOT NULL
);
