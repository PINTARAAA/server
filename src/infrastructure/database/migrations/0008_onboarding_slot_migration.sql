CREATE TABLE IF NOT EXISTS "migration_review_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_type" varchar(80) NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"entity_id" uuid,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "legacy_tutor_offers_archive" (LIKE "tutor_offers");--> statement-breakpoint
ALTER TABLE "legacy_tutor_offers_archive" ADD COLUMN IF NOT EXISTS "review_reason" text;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'legacy_tutor_offers_archive_pkey'
	) THEN
		ALTER TABLE "legacy_tutor_offers_archive" ADD PRIMARY KEY ("id");
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "legacy_tutor_offers_archive" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "legacy_lesson_schedule_slots_archive" (
	"id" uuid PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "registration_schedule_slot_subjects" (
	"slot_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	CONSTRAINT "registration_schedule_slot_subjects_slot_id_subject_id_pk" PRIMARY KEY("slot_id","subject_id")
);--> statement-breakpoint
ALTER TABLE "registration_schedule_slots" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "registration_schedule_slots" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "tutor_offers" ADD COLUMN "registration_slot_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD COLUMN "registration_slot_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD COLUMN "accepted_offer_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD COLUMN "end_time" time;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "registration_schedule_slot_subjects" ADD CONSTRAINT "registration_schedule_slot_subjects_slot_id_registration_schedule_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."registration_schedule_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_schedule_slot_subjects" ADD CONSTRAINT "registration_schedule_slot_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registration_schedule_slot_subjects_subject_id_idx" ON "registration_schedule_slot_subjects" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "registration_schedule_slots_registration_day_idx" ON "registration_schedule_slots" USING btree ("registration_id","day_of_week");--> statement-breakpoint
INSERT INTO "migration_review_items" ("review_type", "entity_type", "entity_id", "details")
SELECT 'REGISTRATION_WITHOUT_SLOTS', 'student_registration', r.id, '{}'::jsonb
FROM "student_registrations" r
WHERE NOT EXISTS (SELECT 1 FROM "registration_schedule_slots" s WHERE s.registration_id = r.id);--> statement-breakpoint
INSERT INTO "migration_review_items" ("review_type", "entity_type", "entity_id", "details")
SELECT 'REGISTRATION_SUBJECTS_WITHOUT_SLOTS', 'student_registration', r.id, jsonb_build_object('subjectCount', count(rs.subject_id))
FROM "student_registrations" r
JOIN "registration_subjects" rs ON rs.registration_id = r.id
WHERE NOT EXISTS (SELECT 1 FROM "registration_schedule_slots" s WHERE s.registration_id = r.id)
GROUP BY r.id;--> statement-breakpoint
INSERT INTO "registration_schedule_slot_subjects" ("slot_id", "subject_id")
SELECT s.id, rs.subject_id
FROM "registration_schedule_slots" s
JOIN "registration_subjects" rs ON rs.registration_id = s.registration_id
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "migration_review_items" ("review_type", "entity_type", "entity_id", "details")
SELECT 'SLOT_WITHOUT_SUBJECTS', 'registration_schedule_slot', s.id, jsonb_build_object('registrationId', s.registration_id)
FROM "registration_schedule_slots" s
WHERE NOT EXISTS (SELECT 1 FROM "registration_schedule_slot_subjects" ss WHERE ss.slot_id = s.id);--> statement-breakpoint
WITH slot_tariffs AS (
	SELECT s.id AS slot_id,
		s.start_time,
		t.session_duration_minutes,
		(EXTRACT(EPOCH FROM s.start_time)::int / 60) + t.session_duration_minutes AS end_minutes
	FROM "registration_schedule_slots" s
	JOIN "student_registrations" r ON r.id = s.registration_id
	JOIN "students" st ON st.id = r.student_id
	JOIN "grades" g ON g.id = st.grade_id
	LEFT JOIN LATERAL (
		SELECT elt.session_duration_minutes
		FROM "education_level_tariffs" elt
		WHERE elt.level_id = g.level_id AND elt.effective_from <= CURRENT_DATE
		ORDER BY elt.effective_from DESC
		LIMIT 1
	) t ON true
)
UPDATE "registration_schedule_slots" s
SET "end_time" = (timestamp '2000-01-01' + s.start_time + make_interval(mins => st.session_duration_minutes))::time,
	"updated_at" = now()
FROM slot_tariffs st
WHERE s.id = st.slot_id
	AND st.session_duration_minutes IS NOT NULL
	AND st.end_minutes < 1440;--> statement-breakpoint
WITH slot_tariffs AS (
	SELECT s.id AS slot_id,
		s.registration_id,
		s.start_time,
		t.session_duration_minutes,
		(EXTRACT(EPOCH FROM s.start_time)::int / 60) + t.session_duration_minutes AS end_minutes
	FROM "registration_schedule_slots" s
	JOIN "student_registrations" r ON r.id = s.registration_id
	JOIN "students" st ON st.id = r.student_id
	JOIN "grades" g ON g.id = st.grade_id
	LEFT JOIN LATERAL (
		SELECT elt.session_duration_minutes
		FROM "education_level_tariffs" elt
		WHERE elt.level_id = g.level_id AND elt.effective_from <= CURRENT_DATE
		ORDER BY elt.effective_from DESC
		LIMIT 1
	) t ON true
)
INSERT INTO "migration_review_items" ("review_type", "entity_type", "entity_id", "details")
SELECT 'SLOT_END_TIME_FALLBACK', 'registration_schedule_slot', slot_id,
	jsonb_build_object('registrationId', registration_id, 'startTime', start_time, 'durationMinutes', session_duration_minutes)
FROM slot_tariffs
WHERE session_duration_minutes IS NULL OR end_minutes >= 1440;--> statement-breakpoint
UPDATE "student_registrations" r
SET "sessions_per_week" = c.cnt, "updated_at" = now()
FROM (
	SELECT registration_id, count(*)::int AS cnt
	FROM "registration_schedule_slots"
	GROUP BY registration_id
) c
WHERE r.id = c.registration_id AND c.cnt BETWEEN 1 AND 7 AND r.sessions_per_week <> c.cnt;--> statement-breakpoint
INSERT INTO "migration_review_items" ("review_type", "entity_type", "entity_id", "details")
SELECT 'SESSIONS_PER_WEEK_OUT_OF_RANGE', 'student_registration', r.id, jsonb_build_object('slotCount', c.cnt)
FROM "student_registrations" r
JOIN (
	SELECT registration_id, count(*)::int AS cnt
	FROM "registration_schedule_slots"
	GROUP BY registration_id
) c ON c.registration_id = r.id
WHERE c.cnt NOT BETWEEN 1 AND 7;--> statement-breakpoint
UPDATE "tutor_offers" o
SET "registration_slot_id" = s.id, "updated_at" = now()
FROM "registration_schedule_slots" s
WHERE o.registration_id = s.registration_id
	AND (SELECT count(*) FROM "registration_schedule_slots" s2 WHERE s2.registration_id = o.registration_id) = 1;--> statement-breakpoint
INSERT INTO "migration_review_items" ("review_type", "entity_type", "entity_id", "details")
SELECT 'AMBIGUOUS_OFFER_ARCHIVED', 'tutor_offer', o.id,
	jsonb_build_object('registrationId', o.registration_id, 'status', o.status,
		'slotCount', (SELECT count(*) FROM "registration_schedule_slots" s WHERE s.registration_id = o.registration_id))
FROM "tutor_offers" o
WHERE o.registration_slot_id IS NULL;--> statement-breakpoint
INSERT INTO "legacy_lesson_schedule_slots_archive" ("id", "payload")
SELECT lss.id,
	to_jsonb(lss) || jsonb_build_object('subjects', COALESCE((
		SELECT jsonb_agg(jsonb_build_object('subjectId', ss.subject_id))
		FROM "lesson_schedule_slot_subjects" ss
		WHERE ss.schedule_slot_id = lss.id
	), '[]'::jsonb))
FROM "lesson_schedule_slots" lss
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
DELETE FROM "lesson_schedule_slot_subjects";--> statement-breakpoint
DELETE FROM "lesson_schedule_slots";--> statement-breakpoint
INSERT INTO "lesson_schedules" ("assignment_id", "is_active", "created_at", "updated_at")
SELECT DISTINCT a.id, true, now(), now()
FROM "student_assignments" a
JOIN "tutor_offers" o ON o.id = a.accepted_offer_id
WHERE o.status = 'ACCEPTED' AND o.registration_slot_id IS NOT NULL
ON CONFLICT ("assignment_id") DO NOTHING;--> statement-breakpoint
UPDATE "lesson_schedules" ls
SET "is_active" = true, "updated_at" = now()
FROM "student_assignments" a
JOIN "tutor_offers" o ON o.id = a.accepted_offer_id
WHERE ls.assignment_id = a.id AND o.status = 'ACCEPTED' AND o.registration_slot_id IS NOT NULL;--> statement-breakpoint
INSERT INTO "lesson_schedule_slots" ("schedule_id", "registration_slot_id", "accepted_offer_id", "day_of_week", "start_time", "end_time", "is_active", "created_at", "updated_at")
SELECT ls.id, rs.id, o.id, rs.day_of_week, rs.start_time, rs.end_time, true, now(), now()
FROM "student_assignments" a
JOIN "tutor_offers" o ON o.id = a.accepted_offer_id
JOIN "registration_schedule_slots" rs ON rs.id = o.registration_slot_id
JOIN "lesson_schedules" ls ON ls.assignment_id = a.id
WHERE o.status = 'ACCEPTED' AND o.registration_slot_id IS NOT NULL
ON CONFLICT ("schedule_id", "day_of_week", "start_time") DO NOTHING;--> statement-breakpoint
INSERT INTO "lesson_schedule_slot_subjects" ("schedule_slot_id", "subject_id")
SELECT lss.id, rss.subject_id
FROM "lesson_schedule_slots" lss
JOIN "registration_schedule_slot_subjects" rss ON rss.slot_id = lss.registration_slot_id
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "lesson_sessions"
WHERE "status" = 'SCHEDULED' AND ("schedule_id" IS NOT NULL OR "occurrence_date" IS NOT NULL);--> statement-breakpoint
UPDATE "lesson_sessions" s
SET "schedule_slot_id" = mapped.slot_id
FROM (
	SELECT DISTINCT ON (lsess.id) lsess.id AS session_id, lss.id AS slot_id
	FROM "lesson_sessions" lsess
	JOIN "lesson_schedules" ls ON ls.id = lsess.schedule_id
	JOIN "lesson_schedule_slots" lss ON lss.schedule_id = ls.id
		AND lss.day_of_week = EXTRACT(ISODOW FROM lsess.session_date)::smallint
		AND lss.start_time = lsess.start_time
	WHERE lsess.schedule_id IS NOT NULL
	ORDER BY lsess.id, lss.id
) mapped
WHERE s.id = mapped.session_id;--> statement-breakpoint
ALTER TABLE "student_assignments" DROP CONSTRAINT IF EXISTS "student_assignments_accepted_offer_id_unique";--> statement-breakpoint
ALTER TABLE "student_assignments" DROP CONSTRAINT IF EXISTS "student_assignments_accepted_offer_id_tutor_offers_id_fk";--> statement-breakpoint
ALTER TABLE "student_assignments" DROP COLUMN "accepted_offer_id";--> statement-breakpoint
INSERT INTO "legacy_tutor_offers_archive" ("id", "registration_id", "tutor_id", "offered_by", "status", "responded_at", "created_at", "updated_at", "review_reason")
SELECT o.id, o.registration_id, o.tutor_id, o.offered_by, o.status, o.responded_at, o.created_at, o.updated_at,
	'Slot ambiguous or missing; replot required'
FROM "tutor_offers" o
WHERE o.registration_slot_id IS NULL
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
DELETE FROM "tutor_offers" WHERE "registration_slot_id" IS NULL;--> statement-breakpoint
ALTER TABLE "tutor_offers" ALTER COLUMN "registration_slot_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tutor_offers" DROP CONSTRAINT IF EXISTS "tutor_offers_registration_id_student_registrations_id_fk";--> statement-breakpoint
ALTER TABLE "tutor_offers" DROP COLUMN "registration_id";--> statement-breakpoint
DROP INDEX IF EXISTS "tutor_offers_registration_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "tutor_offers_one_pending_per_registration_tutor";--> statement-breakpoint
ALTER TABLE "tutor_offers" ADD CONSTRAINT "tutor_offers_registration_slot_id_registration_schedule_slots_id_fk" FOREIGN KEY ("registration_slot_id") REFERENCES "public"."registration_schedule_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tutor_offers_registration_slot_id_idx" ON "tutor_offers" USING btree ("registration_slot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_offers_one_pending_per_slot" ON "tutor_offers" USING btree ("registration_slot_id") WHERE "tutor_offers"."status" = 'PENDING';--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_offers_one_accepted_per_slot" ON "tutor_offers" USING btree ("registration_slot_id") WHERE "tutor_offers"."status" = 'ACCEPTED';--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ALTER COLUMN "registration_slot_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ALTER COLUMN "accepted_offer_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ALTER COLUMN "end_time" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD CONSTRAINT "lesson_schedule_slots_registration_slot_id_registration_schedule_slots_id_fk" FOREIGN KEY ("registration_slot_id") REFERENCES "public"."registration_schedule_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD CONSTRAINT "lesson_schedule_slots_accepted_offer_id_tutor_offers_id_fk" FOREIGN KEY ("accepted_offer_id") REFERENCES "public"."tutor_offers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_schedule_slots_registration_slot_id_idx" ON "lesson_schedule_slots" USING btree ("registration_slot_id");--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD CONSTRAINT "lesson_schedule_slots_accepted_offer_id_unique" UNIQUE("accepted_offer_id");--> statement-breakpoint
ALTER TABLE "lesson_schedule_slots" ADD CONSTRAINT "lesson_schedule_slots_time_check" CHECK ("lesson_schedule_slots"."end_time" > "lesson_schedule_slots"."start_time");--> statement-breakpoint
ALTER TABLE "lesson_sessions" DROP CONSTRAINT IF EXISTS "lesson_sessions_schedule_id_lesson_schedules_id_fk";--> statement-breakpoint
DROP INDEX IF EXISTS "lesson_sessions_schedule_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "lesson_sessions_schedule_slot_occurrence_unique";--> statement-breakpoint
ALTER TABLE "lesson_sessions" DROP COLUMN "schedule_id";--> statement-breakpoint
ALTER TABLE "lesson_sessions" DROP COLUMN "occurrence_date";--> statement-breakpoint
CREATE INDEX "lesson_sessions_schedule_slot_id_idx" ON "lesson_sessions" USING btree ("schedule_slot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_sessions_schedule_slot_session_date_unique" ON "lesson_sessions" USING btree ("schedule_slot_id","session_date") WHERE "lesson_sessions"."schedule_slot_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "registration_subjects" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "registration_subjects" CASCADE;
