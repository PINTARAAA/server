CREATE TABLE "payout_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period" varchar(7) NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"generated_by" uuid NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tutor_payouts" DROP CONSTRAINT "tutor_payouts_billing_run_id_tutor_id_unique";--> statement-breakpoint
ALTER TABLE "tutor_payouts" DROP CONSTRAINT "tutor_payouts_billing_run_id_billing_runs_id_fk";
--> statement-breakpoint
ALTER TABLE "payout_runs" ADD CONSTRAINT "payout_runs_generated_by_users_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payout_runs_period_idx" ON "payout_runs" USING btree ("period");--> statement-breakpoint
CREATE INDEX "payout_runs_generated_by_idx" ON "payout_runs" USING btree ("generated_by");--> statement-breakpoint
ALTER TABLE "tutor_payouts" DROP COLUMN "billing_run_id";