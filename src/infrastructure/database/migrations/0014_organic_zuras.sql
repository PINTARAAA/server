CREATE TYPE "public"."notification_type" AS ENUM('LESSON_REQUEST_REMINDER', 'INVOICE_DUE_SOON', 'INVOICE_OVERDUE');--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"stage" varchar(30),
	"entity_type" varchar(40) NOT NULL,
	"entity_id" uuid NOT NULL,
	"dedupe_key" varchar(200) NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_outbox_dedupe_key_unique" ON "notification_outbox" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notification_outbox_recipient_id_idx" ON "notification_outbox" USING btree ("recipient_id");--> statement-breakpoint
CREATE INDEX "notification_outbox_type_idx" ON "notification_outbox" USING btree ("type");--> statement-breakpoint
CREATE INDEX "notification_outbox_entity_idx" ON "notification_outbox" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "notification_outbox_created_at_idx" ON "notification_outbox" USING btree ("created_at");