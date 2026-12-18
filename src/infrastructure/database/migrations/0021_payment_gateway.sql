CREATE TYPE "public"."invoice_payment_method" AS ENUM('CASH', 'PAYMENT_GATEWAY');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('MIDTRANS');--> statement-breakpoint
CREATE TYPE "public"."payment_transaction_status" AS ENUM('PENDING', 'PENDING_REVIEW', 'SETTLED', 'EXPIRED', 'CANCELLED', 'DENIED', 'FAILED', 'REFUNDED');--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'INVOICE_PAID' BEFORE 'SESSION_ATTENDANCE_VERIFICATION';--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"provider" "payment_provider" DEFAULT 'MIDTRANS' NOT NULL,
	"order_id" varchar(64) NOT NULL,
	"snap_token" text,
	"redirect_url" text,
	"amount" integer NOT NULL,
	"status" "payment_transaction_status" DEFAULT 'PENDING' NOT NULL,
	"payment_type" varchar(50),
	"transaction_id" varchar(100),
	"fraud_status" varchar(50),
	"raw_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone,
	"settled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_amount_check" CHECK ("payment_transactions"."amount" > 0),
	CONSTRAINT "payment_transactions_settled_at_check" CHECK (("payment_transactions"."status" = 'SETTLED' AND "payment_transactions"."settled_at" IS NOT NULL) OR ("payment_transactions"."status" <> 'SETTLED'))
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "payment_method" "invoice_payment_method";--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "payment_provider" "payment_provider";--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "paid_by" uuid;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_transactions_order_id_unique" ON "payment_transactions" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_transactions_active_invoice_unique" ON "payment_transactions" USING btree ("invoice_id") WHERE "payment_transactions"."status" in ('PENDING', 'PENDING_REVIEW');--> statement-breakpoint
CREATE INDEX "payment_transactions_invoice_id_idx" ON "payment_transactions" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payment_transactions_status_idx" ON "payment_transactions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "payment_transactions_transaction_id_idx" ON "payment_transactions" USING btree ("transaction_id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoices_paid_by_idx" ON "invoices" USING btree ("paid_by");--> statement-breakpoint
UPDATE "invoices" SET "payment_method" = 'CASH' WHERE "status" = 'PAID' AND "payment_method" IS NULL;
