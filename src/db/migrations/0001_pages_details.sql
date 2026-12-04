ALTER TYPE "public"."section_type" ADD VALUE IF NOT EXISTS 'features';--> statement-breakpoint
ALTER TYPE "public"."section_type" ADD VALUE IF NOT EXISTS 'testimonials';--> statement-breakpoint
ALTER TYPE "public"."section_type" ADD VALUE IF NOT EXISTS 'stats';--> statement-breakpoint
CREATE TABLE "site_pages" (
	"slug" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"show_in_nav" boolean DEFAULT false NOT NULL,
	"nav_label" text DEFAULT '' NOT NULL,
	"visible" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;