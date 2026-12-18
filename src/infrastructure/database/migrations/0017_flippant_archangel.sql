CREATE TYPE "public"."slot_adjustment_source" AS ENUM('LESSON_REQUEST', 'STUDENT_LEVEL_CHANGE');--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'TUTOR_OFFER_CANCELLED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'STUDENT_CREATED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'STUDENT_UPDATED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'STUDENT_LEVEL_CHANGED';--> statement-breakpoint
ALTER TYPE "public"."offer_status" ADD VALUE 'CANCELLED';
