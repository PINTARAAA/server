CREATE TYPE "public"."lesson_session_status" AS ENUM('SCHEDULED', 'COMPLETED', 'ABSENT', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."offer_status" AS ENUM('PENDING', 'ACCEPTED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "student_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"accepted_offer_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_assignments_accepted_offer_id_unique" UNIQUE("accepted_offer_id"),
	CONSTRAINT "student_assignments_registration_id_tutor_id_unique" UNIQUE("registration_id","tutor_id")
);
--> statement-breakpoint
CREATE TABLE "tutor_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"offered_by" uuid NOT NULL,
	"status" "offer_status" DEFAULT 'PENDING' NOT NULL,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lesson_session_subjects" (
	"lesson_session_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	CONSTRAINT "lesson_session_subjects_lesson_session_id_subject_id_pk" PRIMARY KEY("lesson_session_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "lesson_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"session_date" date NOT NULL,
	"start_time" time NOT NULL,
	"status" "lesson_session_status" DEFAULT 'SCHEDULED' NOT NULL,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone,
	"tariff_id" uuid,
	"price_per_session" integer,
	"tutor_fee" integer,
	"session_duration_minutes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_sessions_assignment_id_session_date_start_time_unique" UNIQUE("assignment_id","session_date","start_time"),
	CONSTRAINT "lesson_sessions_snapshot_check" CHECK ((
        "lesson_sessions"."status" = 'COMPLETED'
        AND "lesson_sessions"."tariff_id" IS NOT NULL
        AND "lesson_sessions"."price_per_session" IS NOT NULL
        AND "lesson_sessions"."tutor_fee" IS NOT NULL
        AND "lesson_sessions"."session_duration_minutes" IS NOT NULL
        AND "lesson_sessions"."price_per_session" > 0
        AND "lesson_sessions"."tutor_fee" >= 0
        AND "lesson_sessions"."tutor_fee" <= "lesson_sessions"."price_per_session"
        AND "lesson_sessions"."session_duration_minutes" > 0
      ) OR (
        "lesson_sessions"."status" <> 'COMPLETED'
        AND "lesson_sessions"."tariff_id" IS NULL
        AND "lesson_sessions"."price_per_session" IS NULL
        AND "lesson_sessions"."tutor_fee" IS NULL
        AND "lesson_sessions"."session_duration_minutes" IS NULL
      ))
);
--> statement-breakpoint
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_registration_id_student_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."student_registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_accepted_offer_id_tutor_offers_id_fk" FOREIGN KEY ("accepted_offer_id") REFERENCES "public"."tutor_offers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_offers" ADD CONSTRAINT "tutor_offers_registration_id_student_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."student_registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_offers" ADD CONSTRAINT "tutor_offers_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_offers" ADD CONSTRAINT "tutor_offers_offered_by_users_id_fk" FOREIGN KEY ("offered_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_session_subjects" ADD CONSTRAINT "lesson_session_subjects_lesson_session_id_lesson_sessions_id_fk" FOREIGN KEY ("lesson_session_id") REFERENCES "public"."lesson_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_session_subjects" ADD CONSTRAINT "lesson_session_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_assignment_id_student_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."student_assignments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_tariff_id_education_level_tariffs_id_fk" FOREIGN KEY ("tariff_id") REFERENCES "public"."education_level_tariffs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_assignments_tutor_id_idx" ON "student_assignments" USING btree ("tutor_id");--> statement-breakpoint
CREATE INDEX "tutor_offers_registration_id_idx" ON "tutor_offers" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "tutor_offers_tutor_id_idx" ON "tutor_offers" USING btree ("tutor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_offers_one_pending_per_registration_tutor" ON "tutor_offers" USING btree ("registration_id","tutor_id") WHERE "tutor_offers"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "lesson_session_subjects_subject_id_idx" ON "lesson_session_subjects" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "lesson_sessions_assignment_id_idx" ON "lesson_sessions" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "lesson_sessions_session_date_idx" ON "lesson_sessions" USING btree ("session_date");--> statement-breakpoint
CREATE INDEX "lesson_sessions_status_idx" ON "lesson_sessions" USING btree ("status");