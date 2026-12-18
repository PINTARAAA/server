CREATE TYPE "public"."invoice_status" AS ENUM('ISSUED', 'PAID');--> statement-breakpoint
CREATE TYPE "public"."tutor_payout_status" AS ENUM('ISSUED', 'PAID');--> statement-breakpoint
CREATE TABLE "billing_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period" varchar(7) NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"generated_by" uuid NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"student_name" varchar(120) NOT NULL,
	"session_date" date NOT NULL,
	"subject_names" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"amount" integer NOT NULL,
	"tutor_fee" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_items_session_id_unique" UNIQUE("session_id"),
	CONSTRAINT "invoice_items_amount_check" CHECK ("invoice_items"."amount" > 0),
	CONSTRAINT "invoice_items_tutor_fee_check" CHECK ("invoice_items"."tutor_fee" >= 0 AND "invoice_items"."tutor_fee" <= "invoice_items"."amount"),
	CONSTRAINT "invoice_items_duration_check" CHECK ("invoice_items"."duration_minutes" > 0)
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"billing_run_id" uuid NOT NULL,
	"parent_id" uuid NOT NULL,
	"invoice_number" varchar(32) NOT NULL,
	"period" varchar(7) NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"total" integer NOT NULL,
	"status" "invoice_status" DEFAULT 'ISSUED' NOT NULL,
	"due_date" date NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "invoices_billing_run_id_parent_id_unique" UNIQUE("billing_run_id","parent_id"),
	CONSTRAINT "invoices_total_check" CHECK ("invoices"."total" >= 0),
	CONSTRAINT "invoices_payment_state_check" CHECK (("invoices"."status" = 'PAID' AND "invoices"."paid_at" IS NOT NULL) OR ("invoices"."status" = 'ISSUED' AND "invoices"."paid_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "tutor_payout_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payout_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"student_name" varchar(120) NOT NULL,
	"session_date" date NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_payout_items_session_id_unique" UNIQUE("session_id"),
	CONSTRAINT "tutor_payout_items_amount_check" CHECK ("tutor_payout_items"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "tutor_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"billing_run_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"total" integer NOT NULL,
	"status" "tutor_payout_status" DEFAULT 'ISSUED' NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_payouts_billing_run_id_tutor_id_unique" UNIQUE("billing_run_id","tutor_id"),
	CONSTRAINT "tutor_payouts_total_check" CHECK ("tutor_payouts"."total" >= 0),
	CONSTRAINT "tutor_payouts_payment_state_check" CHECK (("tutor_payouts"."status" = 'PAID' AND "tutor_payouts"."paid_at" IS NOT NULL) OR ("tutor_payouts"."status" = 'ISSUED' AND "tutor_payouts"."paid_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "billing_runs" ADD CONSTRAINT "billing_runs_generated_by_users_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_session_id_lesson_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."lesson_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_billing_run_id_billing_runs_id_fk" FOREIGN KEY ("billing_run_id") REFERENCES "public"."billing_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_parent_id_users_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_payout_items" ADD CONSTRAINT "tutor_payout_items_payout_id_tutor_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."tutor_payouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_payout_items" ADD CONSTRAINT "tutor_payout_items_session_id_lesson_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."lesson_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_payouts" ADD CONSTRAINT "tutor_payouts_billing_run_id_billing_runs_id_fk" FOREIGN KEY ("billing_run_id") REFERENCES "public"."billing_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_payouts" ADD CONSTRAINT "tutor_payouts_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_runs_period_idx" ON "billing_runs" USING btree ("period");--> statement-breakpoint
CREATE INDEX "billing_runs_generated_by_idx" ON "billing_runs" USING btree ("generated_by");--> statement-breakpoint
CREATE INDEX "invoice_items_invoice_id_idx" ON "invoice_items" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "invoice_items_student_id_idx" ON "invoice_items" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "invoice_items_session_date_idx" ON "invoice_items" USING btree ("session_date");--> statement-breakpoint
CREATE INDEX "invoices_parent_id_idx" ON "invoices" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "invoices_period_idx" ON "invoices" USING btree ("period");--> statement-breakpoint
CREATE INDEX "invoices_status_idx" ON "invoices" USING btree ("status");--> statement-breakpoint
CREATE INDEX "tutor_payout_items_payout_id_idx" ON "tutor_payout_items" USING btree ("payout_id");--> statement-breakpoint
CREATE INDEX "tutor_payout_items_session_date_idx" ON "tutor_payout_items" USING btree ("session_date");--> statement-breakpoint
CREATE INDEX "tutor_payouts_tutor_id_idx" ON "tutor_payouts" USING btree ("tutor_id");--> statement-breakpoint
CREATE INDEX "tutor_payouts_period_idx" ON "tutor_payouts" USING btree ("period");--> statement-breakpoint
CREATE INDEX "tutor_payouts_status_idx" ON "tutor_payouts" USING btree ("status");