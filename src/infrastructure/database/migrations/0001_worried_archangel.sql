CREATE TABLE "education_level_tariffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"level_id" uuid NOT NULL,
	"price_per_session" integer NOT NULL,
	"tutor_fee" integer NOT NULL,
	"session_duration_minutes" integer DEFAULT 90 NOT NULL,
	"effective_from" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "education_level_tariffs_level_id_effective_from_unique" UNIQUE("level_id","effective_from"),
	CONSTRAINT "education_level_tariffs_price_per_session_check" CHECK ("education_level_tariffs"."price_per_session" > 0),
	CONSTRAINT "education_level_tariffs_tutor_fee_check" CHECK ("education_level_tariffs"."tutor_fee" >= 0),
	CONSTRAINT "education_level_tariffs_tutor_fee_le_price_check" CHECK ("education_level_tariffs"."tutor_fee" <= "education_level_tariffs"."price_per_session"),
	CONSTRAINT "education_level_tariffs_session_duration_check" CHECK ("education_level_tariffs"."session_duration_minutes" > 0)
);
--> statement-breakpoint
CREATE TABLE "education_levels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(16) NOT NULL,
	"name" varchar(64) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "education_levels_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "grades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"level_id" uuid NOT NULL,
	"name" varchar(32) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grades_level_id_name_unique" UNIQUE("level_id","name")
);
--> statement-breakpoint
CREATE TABLE "subject_levels" (
	"subject_id" uuid NOT NULL,
	"level_id" uuid NOT NULL,
	CONSTRAINT "subject_levels_subject_id_level_id_pk" PRIMARY KEY("subject_id","level_id")
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(120) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subjects_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "education_level_tariffs" ADD CONSTRAINT "education_level_tariffs_level_id_education_levels_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."education_levels"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_level_id_education_levels_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."education_levels"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_levels" ADD CONSTRAINT "subject_levels_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_levels" ADD CONSTRAINT "subject_levels_level_id_education_levels_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."education_levels"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "education_level_tariffs_level_effective_idx" ON "education_level_tariffs" USING btree ("level_id","effective_from" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "grades_level_id_idx" ON "grades" USING btree ("level_id");--> statement-breakpoint
CREATE INDEX "subject_levels_level_id_idx" ON "subject_levels" USING btree ("level_id");