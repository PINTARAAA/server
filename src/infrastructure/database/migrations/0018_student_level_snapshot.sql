ALTER TABLE "student_registrations" DROP CONSTRAINT "student_registrations_student_id_unique";--> statement-breakpoint
CREATE INDEX "student_registrations_student_id_idx" ON "student_registrations" USING btree ("student_id");--> statement-breakpoint
ALTER TABLE "schedule_slot_adjustments" ALTER COLUMN "request_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_slot_adjustments" ADD COLUMN "source" "slot_adjustment_source" DEFAULT 'LESSON_REQUEST' NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_slot_adjustments" ADD CONSTRAINT "schedule_slot_adjustments_source_request_check" CHECK (("schedule_slot_adjustments"."source" = 'LESSON_REQUEST' AND "schedule_slot_adjustments"."request_id" IS NOT NULL) OR ("schedule_slot_adjustments"."source" = 'STUDENT_LEVEL_CHANGE' AND "schedule_slot_adjustments"."request_id" IS NULL));--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "student_level_id" uuid;--> statement-breakpoint
UPDATE "lesson_sessions" ls
SET "student_level_id" = el.id
FROM "student_assignments" sa
INNER JOIN "student_registrations" sr ON sr.id = sa.registration_id
INNER JOIN "students" s ON s.id = sr.student_id
INNER JOIN "grades" g ON g.id = s.grade_id
INNER JOIN "education_levels" el ON el.id = g.level_id
WHERE ls.assignment_id = sa.id AND ls.student_level_id IS NULL;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ALTER COLUMN "student_level_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_student_level_id_education_levels_id_fk" FOREIGN KEY ("student_level_id") REFERENCES "public"."education_levels"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_sessions_student_level_id_idx" ON "lesson_sessions" USING btree ("student_level_id");
