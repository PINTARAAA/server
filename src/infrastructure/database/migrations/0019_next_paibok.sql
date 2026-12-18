ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_CREATED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_COUNTER_OFFERED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_ACCEPTED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_REJECTED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_CANCELLED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_ADMIN_APPROVED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_ADMIN_REJECTED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'LESSON_REQUEST_REVOKED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'TUTOR_OFFER';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'INVOICE_ISSUED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'SESSION_ATTENDANCE_VERIFICATION';--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"link_path" varchar(500),
	"entity_type" varchar(40) NOT NULL,
	"entity_id" uuid NOT NULL,
	"dedupe_key" varchar(200) NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"email_sent_at" timestamp with time zone,
	"email_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "processed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe_key_unique" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_recipient_created_idx" ON "notifications" USING btree ("recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_recipient_unread_idx" ON "notifications" USING btree ("recipient_id") WHERE "notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_entity_idx" ON "notifications" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "notification_outbox_processed_at_idx" ON "notification_outbox" USING btree ("processed_at");