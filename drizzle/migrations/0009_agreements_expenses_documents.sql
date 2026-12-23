CREATE TYPE "public"."agreement_type" AS ENUM('rental', 'rent_to_own');--> statement-breakpoint
CREATE TYPE "public"."billing_mode" AS ENUM('prorata', 'whole_weeks');--> statement-breakpoint
CREATE TABLE "driver_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"driver_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text,
	"content_type" text,
	"expires_on" date,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"bike_id" uuid,
	"category" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"incurred_on" date NOT NULL,
	"note" text,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "billing_mode" "billing_mode" DEFAULT 'prorata' NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "agreement_type" "agreement_type" DEFAULT 'rental' NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "rto_total_cents" bigint;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "rto_term_weeks" integer;--> statement-breakpoint
ALTER TABLE "driver_documents" ADD CONSTRAINT "driver_documents_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_documents" ADD CONSTRAINT "driver_documents_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_bike_id_bikes_id_fk" FOREIGN KEY ("bike_id") REFERENCES "public"."bikes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "expenses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "driver_documents" ENABLE ROW LEVEL SECURITY;
