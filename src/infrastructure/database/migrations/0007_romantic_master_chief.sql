CREATE TABLE "lesson_schedule_slot_subjects" (
	"schedule_slot_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	CONSTRAINT "lesson_schedule_slot_subjects_schedule_slot_id_subject_id_pk" PRIMARY KEY("schedule_slot_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "lesson_schedule_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"start_time" time NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_schedule_slots_schedule_day_time_unique" UNIQUE("schedule_id","day_of_week","start_time"),
	CONSTRAINT "lesson_schedule_slots_day_of_week_check" CHECK ("lesson_schedule_slots"."day_of_week" >= 1 AND "lesson_schedule_slots"."day_of_week" <= 7)
);
--> statement-breakpoint
CREATE TABLE "lesson_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_schedules_assignment_id_unique" UNIQUE("assignment_id")
);
--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "schedule_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "schedule_slot_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "occurrence_date" date;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slot_subjects" ADD CONSTRAINT "lesson_schedule_slot_subjects_schedule_slot_id_lesson_schedule_slots_id_fk" FOREIGN KEY ("schedule_slot_id") REFERENCES "public"."lesson_schedule_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slot_subjects" ADD CONSTRAINT "lesson_schedule_slot_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD CONSTRAINT "lesson_schedule_slots_schedule_id_lesson_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."lesson_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_schedules" ADD CONSTRAINT "lesson_schedules_assignment_id_student_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."student_assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_schedule_slot_subjects_subject_id_idx" ON "lesson_schedule_slot_subjects" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "lesson_schedule_slots_schedule_id_idx" ON "lesson_schedule_slots" USING btree ("schedule_id");--> statement-breakpoint
CREATE INDEX "lesson_schedules_assignment_id_idx" ON "lesson_schedules" USING btree ("assignment_id");--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_schedule_id_lesson_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."lesson_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_schedule_slot_id_lesson_schedule_slots_id_fk" FOREIGN KEY ("schedule_slot_id") REFERENCES "public"."lesson_schedule_slots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_sessions_schedule_id_idx" ON "lesson_sessions" USING btree ("schedule_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_sessions_schedule_slot_occurrence_unique" ON "lesson_sessions" USING btree ("schedule_slot_id","occurrence_date") WHERE "lesson_sessions"."schedule_slot_id" IS NOT NULL AND "lesson_sessions"."occurrence_date" IS NOT NULL;