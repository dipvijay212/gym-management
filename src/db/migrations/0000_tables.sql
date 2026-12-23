CREATE TYPE "public"."checkin_method" AS ENUM('phone', 'code', 'qr');--> statement-breakpoint
CREATE TYPE "public"."duration_unit" AS ENUM('day', 'month');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('male', 'female', 'other');--> statement-breakpoint
CREATE TYPE "public"."gym_role" AS ENUM('owner', 'staff', 'trainer');--> statement-breakpoint
CREATE TYPE "public"."membership_source" AS ENUM('sale', 'import');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'upi', 'card', 'bank');--> statement-breakpoint
CREATE TYPE "public"."payment_type" AS ENUM('payment', 'void', 'refund');--> statement-breakpoint
CREATE TYPE "public"."saas_payment_type" AS ENUM('payment', 'void');--> statement-breakpoint
CREATE TYPE "public"."subscription_kind" AS ENUM('trial', 'paid');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"membership_id" uuid,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"method" "checkin_method" NOT NULL,
	"checked_in_by" uuid NOT NULL,
	"override_by" uuid,
	"override_reason" text
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"note" text NOT NULL,
	"next_follow_up_on" date,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gym_counters" (
	"gym_id" uuid NOT NULL,
	"name" text NOT NULL,
	"period" text NOT NULL,
	"last_value" integer NOT NULL,
	CONSTRAINT "gym_counters_gym_id_name_period_pk" PRIMARY KEY("gym_id","name","period")
);
--> statement-breakpoint
CREATE TABLE "gym_subscription_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"type" "saas_payment_type" NOT NULL,
	"amount_paise" bigint NOT NULL,
	"method" "payment_method" NOT NULL,
	"reference_no" text,
	"paid_on" date NOT NULL,
	"reason" text,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_subscription_payments_once" UNIQUE("subscription_id","type"),
	CONSTRAINT "saas_amount_ok" CHECK ("gym_subscription_payments"."amount_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "gym_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"kind" "subscription_kind" NOT NULL,
	"saas_plan_id" uuid,
	"plan_name" text NOT NULL,
	"member_limit" integer,
	"price_paise" bigint NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gym_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "gym_role" NOT NULL,
	"phone" text,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_users_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "gyms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"logo_id" text,
	"address" text NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"pincode" text NOT NULL,
	"phone" text NOT NULL,
	"gst_enabled" boolean DEFAULT false NOT NULL,
	"gstin" text,
	"gst_rate_bp" integer DEFAULT 500 NOT NULL,
	"member_code_prefix" text NOT NULL,
	"duplicate_checkin_minutes" integer DEFAULT 60 NOT NULL,
	"staff_can_override" boolean DEFAULT true NOT NULL,
	"suspended_at" timestamp with time zone,
	"suspend_reason" text,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"photo_id" text,
	"gender" "gender",
	"date_of_birth" date,
	"address" text,
	"emergency_name" text,
	"emergency_phone" text,
	"joined_on" date NOT NULL,
	"notes" text,
	"qr_token" text NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_qr_token_unique" UNIQUE("qr_token"),
	CONSTRAINT "members_gym_id_id" UNIQUE("gym_id","id")
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"plan_id" uuid,
	"plan_name" text NOT NULL,
	"duration_value" integer NOT NULL,
	"duration_unit" "duration_unit" NOT NULL,
	"price_paise" bigint NOT NULL,
	"joining_fee_paise" bigint DEFAULT 0 NOT NULL,
	"discount_paise" bigint DEFAULT 0 NOT NULL,
	"total_paise" bigint NOT NULL,
	"gst_rate_bp" integer DEFAULT 0 NOT NULL,
	"gst_paise" bigint DEFAULT 0 NOT NULL,
	"opening_paid_paise" bigint DEFAULT 0 NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"due_date" date,
	"renewed_from_id" uuid,
	"source" "membership_source" DEFAULT 'sale' NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_gym_id_id" UNIQUE("gym_id","id"),
	CONSTRAINT "memberships_gym_id_member" UNIQUE("gym_id","id","member_id"),
	CONSTRAINT "memberships_dates_ok" CHECK ("memberships"."end_date" >= "memberships"."start_date"),
	CONSTRAINT "memberships_total_ok" CHECK ("memberships"."total_paise" = "memberships"."price_paise" + "memberships"."joining_fee_paise" - "memberships"."discount_paise" and "memberships"."total_paise" >= 0 and "memberships"."discount_paise" >= 0 and "memberships"."price_paise" >= 0 and "memberships"."joining_fee_paise" >= 0),
	CONSTRAINT "memberships_opening_ok" CHECK ("memberships"."opening_paid_paise" between 0 and "memberships"."total_paise")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"type" "payment_type" NOT NULL,
	"reverses_payment_id" uuid,
	"amount_paise" bigint NOT NULL,
	"method" "payment_method" NOT NULL,
	"reference_no" text,
	"paid_on" date NOT NULL,
	"receipt_period" text,
	"receipt_no" integer,
	"reason" text,
	"idempotency_key" uuid,
	"collected_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_gym_id_id" UNIQUE("gym_id","id"),
	CONSTRAINT "payments_receipt" UNIQUE("gym_id","receipt_period","receipt_no"),
	CONSTRAINT "payments_idempotency" UNIQUE("gym_id","idempotency_key"),
	CONSTRAINT "payments_amount_ok" CHECK ("payments"."amount_paise" > 0),
	CONSTRAINT "payments_type_ok" CHECK (("payments"."type" = 'payment' and "payments"."receipt_no" is not null and "payments"."receipt_period" is not null and "payments"."reverses_payment_id" is null)
       or ("payments"."type" <> 'payment' and "payments"."receipt_no" is null and "payments"."reverses_payment_id" is not null and "payments"."reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gym_id" uuid NOT NULL,
	"name" text NOT NULL,
	"duration_value" integer NOT NULL,
	"duration_unit" "duration_unit" NOT NULL,
	"price_paise" bigint NOT NULL,
	"joining_fee_paise" bigint DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_gym_id_id" UNIQUE("gym_id","id"),
	CONSTRAINT "plans_values_ok" CHECK ("plans"."duration_value" > 0 and "plans"."price_paise" >= 0 and "plans"."joining_fee_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saas_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"member_limit" integer,
	"price_paise" bigint NOT NULL,
	"duration_months" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saas_plans_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"is_super_admin" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_checked_in_by_users_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_override_by_users_id_fk" FOREIGN KEY ("override_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_gym_id_member_id_members_gym_id_id_fk" FOREIGN KEY ("gym_id","member_id") REFERENCES "public"."members"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_gym_id_membership_id_memberships_gym_id_id_fk" FOREIGN KEY ("gym_id","membership_id") REFERENCES "public"."memberships"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_gym_id_member_id_members_gym_id_id_fk" FOREIGN KEY ("gym_id","member_id") REFERENCES "public"."members"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_counters" ADD CONSTRAINT "gym_counters_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_subscription_payments" ADD CONSTRAINT "gym_subscription_payments_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_subscription_payments" ADD CONSTRAINT "gym_subscription_payments_subscription_id_gym_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."gym_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_subscription_payments" ADD CONSTRAINT "gym_subscription_payments_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_subscriptions" ADD CONSTRAINT "gym_subscriptions_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_subscriptions" ADD CONSTRAINT "gym_subscriptions_saas_plan_id_saas_plans_id_fk" FOREIGN KEY ("saas_plan_id") REFERENCES "public"."saas_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_users" ADD CONSTRAINT "gym_users_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_users" ADD CONSTRAINT "gym_users_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_gym_id_member_id_members_gym_id_id_fk" FOREIGN KEY ("gym_id","member_id") REFERENCES "public"."members"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_gym_id_plan_id_plans_gym_id_id_fk" FOREIGN KEY ("gym_id","plan_id") REFERENCES "public"."plans"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_gym_id_renewed_from_id_memberships_gym_id_id_fk" FOREIGN KEY ("gym_id","renewed_from_id") REFERENCES "public"."memberships"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_collected_by_users_id_fk" FOREIGN KEY ("collected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_gym_id_membership_id_member_id_memberships_gym_id_id_member_id_fk" FOREIGN KEY ("gym_id","membership_id","member_id") REFERENCES "public"."memberships"("gym_id","id","member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_gym_id_reverses_payment_id_payments_gym_id_id_fk" FOREIGN KEY ("gym_id","reverses_payment_id") REFERENCES "public"."payments"("gym_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_gym_id_gyms_id_fk" FOREIGN KEY ("gym_id") REFERENCES "public"."gyms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "attendance_gym_time" ON "attendance" USING btree ("gym_id","checked_in_at");--> statement-breakpoint
CREATE INDEX "attendance_gym_member" ON "attendance" USING btree ("gym_id","member_id","checked_in_at");--> statement-breakpoint
CREATE INDEX "audit_logs_gym_idx" ON "audit_logs" USING btree ("gym_id","created_at");--> statement-breakpoint
CREATE INDEX "follow_ups_gym_member" ON "follow_ups" USING btree ("gym_id","member_id","created_at");--> statement-breakpoint
CREATE INDEX "follow_ups_gym_next" ON "follow_ups" USING btree ("gym_id","next_follow_up_on");--> statement-breakpoint
CREATE INDEX "gym_subscription_payments_gym_idx" ON "gym_subscription_payments" USING btree ("gym_id","paid_on");--> statement-breakpoint
CREATE INDEX "gym_subscriptions_gym_idx" ON "gym_subscriptions" USING btree ("gym_id","ends_on");--> statement-breakpoint
CREATE INDEX "gym_users_gym_idx" ON "gym_users" USING btree ("gym_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_gym_phone" ON "members" USING btree ("gym_id","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "members_gym_code" ON "members" USING btree ("gym_id","code");--> statement-breakpoint
CREATE INDEX "members_gym_joined" ON "members" USING btree ("gym_id","joined_on");--> statement-breakpoint
CREATE INDEX "memberships_gym_end" ON "memberships" USING btree ("gym_id","end_date");--> statement-breakpoint
CREATE INDEX "memberships_gym_member" ON "memberships" USING btree ("gym_id","member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_one_void" ON "payments" USING btree ("reverses_payment_id") WHERE "payments"."type" = 'void';--> statement-breakpoint
CREATE INDEX "payments_gym_paid" ON "payments" USING btree ("gym_id","paid_on");--> statement-breakpoint
CREATE INDEX "payments_gym_membership" ON "payments" USING btree ("gym_id","membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_gym_name" ON "plans" USING btree ("gym_id",lower("name"));--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");