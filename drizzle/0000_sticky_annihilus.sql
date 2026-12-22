CREATE TYPE "public"."widget_type" AS ENUM('hours', 'status');--> statement-breakpoint
CREATE TABLE "access_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"dashboard_id" uuid,
	"code_hash" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dashboards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"client_name" text NOT NULL,
	"logo_url" text,
	"domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"allowed_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"enabled_widgets" text[] DEFAULT ARRAY['hours', 'status', 'releases', 'reports']::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dashboards_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dashboard_id" uuid NOT NULL,
	"website" text NOT NULL,
	"release_date" date NOT NULL,
	"description" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dashboard_id" uuid NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"report_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "widget_months" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dashboard_id" uuid NOT NULL,
	"month" date NOT NULL,
	"development" numeric(7, 2),
	"strategy_design" numeric(7, 2),
	"total" numeric(7, 2),
	"retainer_purchased" numeric(7, 2),
	"additional_approved" numeric(7, 2),
	"available" numeric(7, 2),
	"used" numeric(7, 2),
	"remaining" numeric(7, 2),
	CONSTRAINT "widget_months_dashboard_month_unique" UNIQUE("dashboard_id","month")
);
--> statement-breakpoint
CREATE TABLE "widget_quarters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dashboard_id" uuid NOT NULL,
	"quarter" date NOT NULL,
	"development" numeric(7, 2),
	"strategy_design" numeric(7, 2),
	"total" numeric(7, 2),
	CONSTRAINT "widget_quarters_dashboard_quarter_unique" UNIQUE("dashboard_id","quarter")
);
--> statement-breakpoint
CREATE TABLE "widget_weeks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dashboard_id" uuid NOT NULL,
	"widget_type" "widget_type" NOT NULL,
	"week_start" date NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "widget_weeks_dashboard_widget_week_unique" UNIQUE("dashboard_id","widget_type","week_start")
);
--> statement-breakpoint
ALTER TABLE "access_codes" ADD CONSTRAINT "access_codes_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_links" ADD CONSTRAINT "report_links_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widget_months" ADD CONSTRAINT "widget_months_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widget_quarters" ADD CONSTRAINT "widget_quarters_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widget_weeks" ADD CONSTRAINT "widget_weeks_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_codes_email_idx" ON "access_codes" USING btree ("email");--> statement-breakpoint
CREATE INDEX "access_codes_token_hash_idx" ON "access_codes" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "releases_dashboard_date_idx" ON "releases" USING btree ("dashboard_id","release_date");--> statement-breakpoint
CREATE INDEX "report_links_dashboard_created_idx" ON "report_links" USING btree ("dashboard_id","created_at");