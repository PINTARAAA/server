CREATE TYPE "public"."registration_status" AS ENUM('PENDING', 'VERIFIED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."student_gender" AS ENUM('MALE', 'FEMALE');--> statement-breakpoint
CREATE TABLE "registration_schedule_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	CONSTRAINT "registration_schedule_slots_day_of_week_check" CHECK ("registration_schedule_slots"."day_of_week" >= 1 AND "registration_schedule_slots"."day_of_week" <= 7),
	CONSTRAINT "registration_schedule_slots_time_check" CHECK ("registration_schedule_slots"."end_time" > "registration_schedule_slots"."start_time")
);
--> statement-breakpoint
CREATE TABLE "registration_subjects" (
	"registration_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	CONSTRAINT "registration_subjects_registration_id_subject_id_pk" PRIMARY KEY("registration_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "student_registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"status" "registration_status" DEFAULT 'PENDING' NOT NULL,
	"sessions_per_week" smallint NOT NULL,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_registrations_student_id_unique" UNIQUE("student_id"),
	CONSTRAINT "student_registrations_sessions_per_week_check" CHECK ("student_registrations"."sessions_per_week" >= 1 AND "student_registrations"."sessions_per_week" <= 7)
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"gender" "student_gender" NOT NULL,
	"birth_date" date NOT NULL,
	"school_name" varchar(160) NOT NULL,
	"grade_id" uuid NOT NULL,
	"address" text NOT NULL,
	"latitude" numeric(9, 6) NOT NULL,
	"longitude" numeric(9, 6) NOT NULL,
	"identity_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "students_latitude_check" CHECK ("students"."latitude" >= -90 AND "students"."latitude" <= 90),
	CONSTRAINT "students_longitude_check" CHECK ("students"."longitude" >= -180 AND "students"."longitude" <= 180)
);
--> statement-breakpoint
ALTER TABLE "registration_schedule_slots" ADD CONSTRAINT "registration_schedule_slots_registration_id_student_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."student_registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_subjects" ADD CONSTRAINT "registration_subjects_registration_id_student_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."student_registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_subjects" ADD CONSTRAINT "registration_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_registrations" ADD CONSTRAINT "student_registrations_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_registrations" ADD CONSTRAINT "student_registrations_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_parent_id_users_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_grade_id_grades_id_fk" FOREIGN KEY ("grade_id") REFERENCES "public"."grades"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registration_schedule_slots_registration_id_idx" ON "registration_schedule_slots" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "registration_subjects_subject_id_idx" ON "registration_subjects" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "student_registrations_status_idx" ON "student_registrations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "students_parent_id_idx" ON "students" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "students_grade_id_idx" ON "students" USING btree ("grade_id");