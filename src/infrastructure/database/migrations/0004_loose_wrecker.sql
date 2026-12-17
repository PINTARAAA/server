CREATE TABLE "tutor_availabilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tutor_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	CONSTRAINT "tutor_availabilities_day_of_week_check" CHECK ("tutor_availabilities"."day_of_week" >= 1 AND "tutor_availabilities"."day_of_week" <= 7),
	CONSTRAINT "tutor_availabilities_time_check" CHECK ("tutor_availabilities"."end_time" > "tutor_availabilities"."start_time")
);
--> statement-breakpoint
CREATE TABLE "tutor_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"bio" text,
	"address" text,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_profiles_latitude_check" CHECK ("tutor_profiles"."latitude" >= -90 AND "tutor_profiles"."latitude" <= 90),
	CONSTRAINT "tutor_profiles_longitude_check" CHECK ("tutor_profiles"."longitude" >= -180 AND "tutor_profiles"."longitude" <= 180),
	CONSTRAINT "tutor_profiles_coordinates_pair_check" CHECK (("tutor_profiles"."latitude" IS NULL AND "tutor_profiles"."longitude" IS NULL) OR ("tutor_profiles"."latitude" IS NOT NULL AND "tutor_profiles"."longitude" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "tutor_subjects" (
	"tutor_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"level_id" uuid NOT NULL,
	CONSTRAINT "tutor_subjects_tutor_id_subject_id_level_id_pk" PRIMARY KEY("tutor_id","subject_id","level_id")
);
--> statement-breakpoint
ALTER TABLE "tutor_availabilities" ADD CONSTRAINT "tutor_availabilities_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_subjects" ADD CONSTRAINT "tutor_subjects_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_subjects" ADD CONSTRAINT "tutor_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_subjects" ADD CONSTRAINT "tutor_subjects_level_id_education_levels_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."education_levels"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tutor_availabilities_tutor_day_idx" ON "tutor_availabilities" USING btree ("tutor_id","day_of_week");--> statement-breakpoint
CREATE INDEX "tutor_subjects_subject_level_idx" ON "tutor_subjects" USING btree ("subject_id","level_id");--> statement-breakpoint
CREATE INDEX "tutor_subjects_tutor_id_idx" ON "tutor_subjects" USING btree ("tutor_id");