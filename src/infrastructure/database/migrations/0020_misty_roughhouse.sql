ALTER TABLE "lesson_sessions" ADD COLUMN "parent_rating" smallint;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "parent_rating_comment" varchar(500);--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "parent_rated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "parent_rating_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "parent_rating_edit_count" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_parent_rating_range_check" CHECK ("lesson_sessions"."parent_rating" IS NULL OR (
        "lesson_sessions"."parent_rating" >= 1
        AND "lesson_sessions"."parent_rating" <= 5
      ));--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_parent_rating_comment_check" CHECK ("lesson_sessions"."parent_rating_comment" IS NULL OR "lesson_sessions"."parent_rating" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_parent_rating_edit_count_check" CHECK ("lesson_sessions"."parent_rating_edit_count" >= 0 AND "lesson_sessions"."parent_rating_edit_count" <= 1);