CREATE TYPE "public"."payment_kind" AS ENUM('rent', 'deposit');--> statement-breakpoint
ALTER TYPE "public"."reminder_template" ADD VALUE 'planned_service';--> statement-breakpoint
ALTER TYPE "public"."reminder_template" ADD VALUE 'weekly_report';--> statement-breakpoint
CREATE TABLE "planned_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"bike_id" uuid NOT NULL,
	"service_type_id" uuid NOT NULL,
	"planned_for" date NOT NULL,
	"note" text,
	"done_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "service_schedules" ADD COLUMN "last_service_estimated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "kind" "payment_kind" DEFAULT 'rent' NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_services" ADD CONSTRAINT "planned_services_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_services" ADD CONSTRAINT "planned_services_bike_id_bikes_id_fk" FOREIGN KEY ("bike_id") REFERENCES "public"."bikes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_services" ADD CONSTRAINT "planned_services_service_type_id_service_types_id_fk" FOREIGN KEY ("service_type_id") REFERENCES "public"."service_types"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "planned_services" ENABLE ROW LEVEL SECURITY;
