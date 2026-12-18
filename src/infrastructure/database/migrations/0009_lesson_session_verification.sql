ALTER TYPE "public"."lesson_session_status" ADD VALUE 'PENDING_VERIFICATION' BEFORE 'COMPLETED';--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "end_time" time;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "material" text;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "photo_key" text;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "photo_mime_type" text;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "photo_size_bytes" integer;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "tutor_verified_by" uuid;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "tutor_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "parent_verified_by" uuid;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "parent_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_tutor_verified_by_users_id_fk" FOREIGN KEY ("tutor_verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_parent_verified_by_users_id_fk" FOREIGN KEY ("parent_verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_attendance_content_check" CHECK ("lesson_sessions"."status"::text NOT IN ('PENDING_VERIFICATION', 'COMPLETED') OR (
        "lesson_sessions"."material" IS NOT NULL
        AND length(trim("lesson_sessions"."material")) > 0
        AND "lesson_sessions"."photo_key" IS NOT NULL
        AND "lesson_sessions"."photo_mime_type" IS NOT NULL
        AND "lesson_sessions"."photo_size_bytes" IS NOT NULL
        AND "lesson_sessions"."photo_size_bytes" > 0
      ));--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_completion_verification_check" CHECK ("lesson_sessions"."status"::text <> 'COMPLETED' OR (
        "lesson_sessions"."tutor_verified_at" IS NOT NULL
        AND "lesson_sessions"."parent_verified_at" IS NOT NULL
      ));