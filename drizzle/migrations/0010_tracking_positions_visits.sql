CREATE TABLE "bike_positions" (
	"bike_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"description" text,
	"ignition" boolean,
	"speed_kmh" integer,
	"event_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"moved_without_engine_at" timestamp with time zone,
	"moved_without_engine_meters" integer
);
--> statement-breakpoint
CREATE TABLE "geofence_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"bike_id" uuid NOT NULL,
	"geofence_id" text NOT NULL,
	"geofence_name" text NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"exited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bike_positions" ADD CONSTRAINT "bike_positions_bike_id_bikes_id_fk" FOREIGN KEY ("bike_id") REFERENCES "public"."bikes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bike_positions" ADD CONSTRAINT "bike_positions_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geofence_visits" ADD CONSTRAINT "geofence_visits_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geofence_visits" ADD CONSTRAINT "geofence_visits_bike_id_bikes_id_fk" FOREIGN KEY ("bike_id") REFERENCES "public"."bikes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "geofence_visits_unique" ON "geofence_visits" USING btree ("bike_id","geofence_id","entered_at");
ALTER TABLE "bike_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "geofence_visits" ENABLE ROW LEVEL SECURITY;
