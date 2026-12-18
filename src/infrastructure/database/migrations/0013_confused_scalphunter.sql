CREATE TYPE "public"."activity_action" AS ENUM('REQUEST_CREATED', 'REQUEST_COUNTER_OFFERED', 'REQUEST_ACCEPTED', 'REQUEST_REJECTED', 'REQUEST_CANCELLED', 'REQUEST_EXPIRED', 'REQUEST_ADMIN_APPROVED', 'REQUEST_ADMIN_REJECTED', 'REQUEST_REVOKED', 'ADJUSTMENT_CREATED', 'ADJUSTMENT_UPDATED', 'ADJUSTMENT_CANCELLED', 'TUTOR_OFFER_SUPERSEDED');--> statement-breakpoint
CREATE TYPE "public"."activity_actor_role" AS ENUM('ADMIN', 'TUTOR', 'PARENT', 'SYSTEM');--> statement-breakpoint
CREATE TYPE "public"."leave_change_action" AS ENUM('SHORTEN', 'CANCEL');--> statement-breakpoint
CREATE TYPE "public"."lesson_request_status" AS ENUM('PENDING_RESPONSE', 'PENDING_ADMIN', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."lesson_request_type" AS ENUM('SCHEDULE_CHANGE', 'LEAVE', 'LEAVE_CHANGE', 'TERMINATION');--> statement-breakpoint
CREATE TYPE "public"."schedule_change_mode" AS ENUM('TEMPORARY', 'PERMANENT');--> statement-breakpoint
CREATE TYPE "public"."slot_adjustment_kind" AS ENUM('TEMPORARY_CHANGE', 'PERMANENT_CHANGE', 'LEAVE', 'TERMINATION');--> statement-breakpoint
CREATE TYPE "public"."slot_adjustment_status" AS ENUM('ACTIVE', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"actor_role" "activity_actor_role" NOT NULL,
	"action" "activity_action" NOT NULL,
	"entity_type" varchar(40) NOT NULL,
	"entity_id" uuid NOT NULL,
	"request_id" uuid,
	"student_id" uuid,
	"schedule_slot_id" uuid,
	"summary" text NOT NULL,
	"note" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lesson_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "lesson_request_type" NOT NULL,
	"status" "lesson_request_status" NOT NULL,
	"schedule_slot_id" uuid NOT NULL,
	"requester_id" uuid NOT NULL,
	"requester_role" "user_role" NOT NULL,
	"reason" text,
	"change_mode" "schedule_change_mode",
	"new_day_of_week" smallint,
	"new_start_time" time,
	"new_end_time" time,
	"effective_from" date,
	"effective_to" date,
	"leave_change_action" "leave_change_action",
	"target_request_id" uuid,
	"last_proposed_by" uuid NOT NULL,
	"resolution_note" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_requests_requester_role_check" CHECK ("lesson_requests"."requester_role" IN ('PARENT', 'TUTOR')),
	CONSTRAINT "lesson_requests_schedule_change_terms_check" CHECK ("lesson_requests"."type" <> 'SCHEDULE_CHANGE' OR (
        "lesson_requests"."change_mode" IS NOT NULL
        AND "lesson_requests"."new_day_of_week" IS NOT NULL
        AND "lesson_requests"."new_day_of_week" >= 1
        AND "lesson_requests"."new_day_of_week" <= 7
        AND "lesson_requests"."new_start_time" IS NOT NULL
        AND "lesson_requests"."new_end_time" IS NOT NULL
        AND "lesson_requests"."new_end_time" > "lesson_requests"."new_start_time"
        AND "lesson_requests"."effective_from" IS NOT NULL
        AND (
          ("lesson_requests"."change_mode" = 'TEMPORARY' AND "lesson_requests"."effective_to" IS NOT NULL AND "lesson_requests"."effective_to" >= "lesson_requests"."effective_from")
          OR ("lesson_requests"."change_mode" = 'PERMANENT' AND "lesson_requests"."effective_to" IS NULL)
        )
        AND "lesson_requests"."leave_change_action" IS NULL
        AND "lesson_requests"."target_request_id" IS NULL
      )),
	CONSTRAINT "lesson_requests_leave_terms_check" CHECK ("lesson_requests"."type" <> 'LEAVE' OR (
        "lesson_requests"."effective_from" IS NOT NULL
        AND "lesson_requests"."effective_to" IS NOT NULL
        AND "lesson_requests"."effective_to" >= "lesson_requests"."effective_from"
        AND "lesson_requests"."change_mode" IS NULL
        AND "lesson_requests"."new_day_of_week" IS NULL
        AND "lesson_requests"."new_start_time" IS NULL
        AND "lesson_requests"."new_end_time" IS NULL
        AND "lesson_requests"."leave_change_action" IS NULL
        AND "lesson_requests"."target_request_id" IS NULL
      )),
	CONSTRAINT "lesson_requests_leave_change_terms_check" CHECK ("lesson_requests"."type" <> 'LEAVE_CHANGE' OR (
        "lesson_requests"."target_request_id" IS NOT NULL
        AND "lesson_requests"."leave_change_action" IS NOT NULL
        AND "lesson_requests"."effective_from" IS NULL
        AND (
          ("lesson_requests"."leave_change_action" = 'SHORTEN' AND "lesson_requests"."effective_to" IS NOT NULL)
          OR ("lesson_requests"."leave_change_action" = 'CANCEL' AND "lesson_requests"."effective_to" IS NULL)
        )
        AND "lesson_requests"."change_mode" IS NULL
        AND "lesson_requests"."new_day_of_week" IS NULL
        AND "lesson_requests"."new_start_time" IS NULL
        AND "lesson_requests"."new_end_time" IS NULL
      )),
	CONSTRAINT "lesson_requests_termination_terms_check" CHECK ("lesson_requests"."type" <> 'TERMINATION' OR (
        "lesson_requests"."effective_from" IS NOT NULL
        AND "lesson_requests"."effective_to" IS NULL
        AND "lesson_requests"."change_mode" IS NULL
        AND "lesson_requests"."new_day_of_week" IS NULL
        AND "lesson_requests"."new_start_time" IS NULL
        AND "lesson_requests"."new_end_time" IS NULL
        AND "lesson_requests"."leave_change_action" IS NULL
        AND "lesson_requests"."target_request_id" IS NULL
      ))
);
--> statement-breakpoint
CREATE TABLE "schedule_slot_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_slot_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"kind" "slot_adjustment_kind" NOT NULL,
	"status" "slot_adjustment_status" DEFAULT 'ACTIVE' NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"new_day_of_week" smallint,
	"new_start_time" time,
	"new_end_time" time,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_slot_adjustments_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "schedule_slot_adjustments_kind_terms_check" CHECK ((
        "schedule_slot_adjustments"."kind" = 'TEMPORARY_CHANGE'
        AND "schedule_slot_adjustments"."effective_to" IS NOT NULL
        AND "schedule_slot_adjustments"."effective_to" >= "schedule_slot_adjustments"."effective_from"
        AND "schedule_slot_adjustments"."new_day_of_week" IS NOT NULL
        AND "schedule_slot_adjustments"."new_day_of_week" >= 1
        AND "schedule_slot_adjustments"."new_day_of_week" <= 7
        AND "schedule_slot_adjustments"."new_start_time" IS NOT NULL
        AND "schedule_slot_adjustments"."new_end_time" IS NOT NULL
        AND "schedule_slot_adjustments"."new_end_time" > "schedule_slot_adjustments"."new_start_time"
      ) OR (
        "schedule_slot_adjustments"."kind" = 'PERMANENT_CHANGE'
        AND "schedule_slot_adjustments"."effective_to" IS NULL
        AND "schedule_slot_adjustments"."new_day_of_week" IS NOT NULL
        AND "schedule_slot_adjustments"."new_day_of_week" >= 1
        AND "schedule_slot_adjustments"."new_day_of_week" <= 7
        AND "schedule_slot_adjustments"."new_start_time" IS NOT NULL
        AND "schedule_slot_adjustments"."new_end_time" IS NOT NULL
        AND "schedule_slot_adjustments"."new_end_time" > "schedule_slot_adjustments"."new_start_time"
      ) OR (
        "schedule_slot_adjustments"."kind" = 'LEAVE'
        AND "schedule_slot_adjustments"."effective_to" IS NOT NULL
        AND "schedule_slot_adjustments"."effective_to" >= "schedule_slot_adjustments"."effective_from"
        AND "schedule_slot_adjustments"."new_day_of_week" IS NULL
        AND "schedule_slot_adjustments"."new_start_time" IS NULL
        AND "schedule_slot_adjustments"."new_end_time" IS NULL
      ) OR (
        "schedule_slot_adjustments"."kind" = 'TERMINATION'
        AND "schedule_slot_adjustments"."effective_to" IS NULL
        AND "schedule_slot_adjustments"."new_day_of_week" IS NULL
        AND "schedule_slot_adjustments"."new_start_time" IS NULL
        AND "schedule_slot_adjustments"."new_end_time" IS NULL
      )),
	CONSTRAINT "schedule_slot_adjustments_cancellation_check" CHECK ((
        "schedule_slot_adjustments"."status" = 'CANCELLED' AND "schedule_slot_adjustments"."cancelled_at" IS NOT NULL
      ) OR (
        "schedule_slot_adjustments"."status" = 'ACTIVE' AND "schedule_slot_adjustments"."cancelled_at" IS NULL
      ))
);
--> statement-breakpoint
DROP INDEX "tutor_offers_one_accepted_per_slot";--> statement-breakpoint
ALTER TABLE "tutor_offers" ADD COLUMN "superseded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD COLUMN "schedule_adjustment_id" uuid;--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_request_id_lesson_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."lesson_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_schedule_slot_id_lesson_schedule_slots_id_fk" FOREIGN KEY ("schedule_slot_id") REFERENCES "public"."lesson_schedule_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_requests" ADD CONSTRAINT "lesson_requests_schedule_slot_id_lesson_schedule_slots_id_fk" FOREIGN KEY ("schedule_slot_id") REFERENCES "public"."lesson_schedule_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_requests" ADD CONSTRAINT "lesson_requests_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_requests" ADD CONSTRAINT "lesson_requests_target_request_id_lesson_requests_id_fk" FOREIGN KEY ("target_request_id") REFERENCES "public"."lesson_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_requests" ADD CONSTRAINT "lesson_requests_last_proposed_by_users_id_fk" FOREIGN KEY ("last_proposed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_requests" ADD CONSTRAINT "lesson_requests_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_slot_adjustments" ADD CONSTRAINT "schedule_slot_adjustments_schedule_slot_id_lesson_schedule_slots_id_fk" FOREIGN KEY ("schedule_slot_id") REFERENCES "public"."lesson_schedule_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_slot_adjustments" ADD CONSTRAINT "schedule_slot_adjustments_request_id_lesson_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."lesson_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_slot_adjustments" ADD CONSTRAINT "schedule_slot_adjustments_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_logs_created_at_idx" ON "activity_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "activity_logs_request_id_idx" ON "activity_logs" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "activity_logs_entity_idx" ON "activity_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "activity_logs_student_id_idx" ON "activity_logs" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "activity_logs_schedule_slot_id_idx" ON "activity_logs" USING btree ("schedule_slot_id");--> statement-breakpoint
CREATE INDEX "activity_logs_actor_id_idx" ON "activity_logs" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "lesson_requests_schedule_slot_id_idx" ON "lesson_requests" USING btree ("schedule_slot_id");--> statement-breakpoint
CREATE INDEX "lesson_requests_status_idx" ON "lesson_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "lesson_requests_type_idx" ON "lesson_requests" USING btree ("type");--> statement-breakpoint
CREATE INDEX "lesson_requests_requester_id_idx" ON "lesson_requests" USING btree ("requester_id");--> statement-breakpoint
CREATE INDEX "lesson_requests_effective_from_idx" ON "lesson_requests" USING btree ("effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_requests_one_pending_per_slot" ON "lesson_requests" USING btree ("schedule_slot_id") WHERE "lesson_requests"."status" IN ('PENDING_RESPONSE', 'PENDING_ADMIN');--> statement-breakpoint
CREATE INDEX "schedule_slot_adjustments_schedule_slot_id_idx" ON "schedule_slot_adjustments" USING btree ("schedule_slot_id");--> statement-breakpoint
CREATE INDEX "schedule_slot_adjustments_request_id_idx" ON "schedule_slot_adjustments" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "schedule_slot_adjustments_effective_idx" ON "schedule_slot_adjustments" USING btree ("effective_from","effective_to");--> statement-breakpoint
CREATE INDEX "schedule_slot_adjustments_status_idx" ON "schedule_slot_adjustments" USING btree ("status");--> statement-breakpoint
ALTER TABLE "lesson_sessions" ADD CONSTRAINT "lesson_sessions_schedule_adjustment_id_schedule_slot_adjustments_id_fk" FOREIGN KEY ("schedule_adjustment_id") REFERENCES "public"."schedule_slot_adjustments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_sessions_schedule_adjustment_id_idx" ON "lesson_sessions" USING btree ("schedule_adjustment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_offers_one_accepted_per_slot" ON "tutor_offers" USING btree ("registration_slot_id") WHERE "tutor_offers"."status" = 'ACCEPTED' AND "tutor_offers"."superseded_at" IS NULL;