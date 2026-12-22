// Database tables (Drizzle). The tables come from docs/spec.md, "Data model"; RD-01 adds them and
// the first migration. Keep this file the only place where table shapes are defined.
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const widgetType = pgEnum("widget_type", ["hours", "status"]);

const hours = (name: string) => numeric(name, { precision: 7, scale: 2, mode: "number" });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dashboards = pgTable("dashboards", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  clientName: text("client_name").notNull(),
  logoUrl: text("logo_url"),
  domains: text("domains").array().notNull().default(sql`'{}'::text[]`),
  allowedDomains: text("allowed_domains").array().notNull().default(sql`'{}'::text[]`),
  published: boolean("published").notNull().default(false),
  enabledWidgets: text("enabled_widgets")
    .array()
    .notNull()
    .default(sql`ARRAY['hours', 'status', 'releases', 'reports']::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const widgetWeeks = pgTable(
  "widget_weeks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    widgetType: widgetType("widget_type").notNull(),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    data: jsonb("data").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique("widget_weeks_dashboard_widget_week_unique").on(
      table.dashboardId,
      table.widgetType,
      table.weekStart,
    ),
  ],
);

export const widgetMonths = pgTable(
  "widget_months",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    month: date("month", { mode: "string" }).notNull(),
    development: hours("development"),
    strategyDesign: hours("strategy_design"),
    total: hours("total"),
    retainerPurchased: hours("retainer_purchased"),
    additionalApproved: hours("additional_approved"),
    available: hours("available"),
    used: hours("used"),
    remaining: hours("remaining"),
  },
  (table) => [unique("widget_months_dashboard_month_unique").on(table.dashboardId, table.month)],
);

export const widgetQuarters = pgTable(
  "widget_quarters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    quarter: date("quarter", { mode: "string" }).notNull(),
    development: hours("development"),
    strategyDesign: hours("strategy_design"),
    total: hours("total"),
  },
  (table) => [unique("widget_quarters_dashboard_quarter_unique").on(table.dashboardId, table.quarter)],
);

export const releases = pgTable(
  "releases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    website: text("website").notNull(),
    releaseDate: date("release_date", { mode: "string" }).notNull(),
    description: text("description").notNull(),
  },
  (table) => [index("releases_dashboard_date_idx").on(table.dashboardId, table.releaseDate)],
);

export const reportLinks = pgTable(
  "report_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    reportDate: date("report_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("report_links_dashboard_created_idx").on(table.dashboardId, table.createdAt)],
);

export const accessCodes = pgTable(
  "access_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    dashboardId: uuid("dashboard_id").references(() => dashboards.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("access_codes_email_idx").on(table.email),
    index("access_codes_token_hash_idx").on(table.tokenHash),
  ],
);
