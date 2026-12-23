# Reporting Dashboard PoC: Technical Specification

> Copied from the [Technical Specification tab](https://docs.google.com/document/d/1vdqp0fhhwwgVKVqQoyxOkm_5PWYtvrVqPTd44347QyQ/edit) of the specification document on 22 Dec 2026. This file is the version the code follows; update it in the same PR when behaviour, tables, routes or configuration change.

## Summary

We build the proof of concept as one Next.js application on Vercel, with a Neon Postgres database and email sent through Resend. It has two parts: an admin area where Spark admins manage users and dashboards, enter Hours and Status Updates week by week, and keep the Releases and Reports lists, and published dashboards that viewers open after confirming their email with a code or magic link. Nobody registers and nobody has a password. The PoC covers the four agreed widgets and nothing else: Hours & Retainer, Status Updates & Planned Work, Releases, and Reports & Documentation.

## Scope

### In scope

* Admin area to add and delete admin users and to create, edit, publish and delete dashboards.
* Every dashboard has the four widgets in a fixed order, and admins switch each one on or off.
* Week-by-week entry for Hours and Status Updates, plus month and quarter values for Hours; Releases and Reports are simple lists.
* Published, read-only dashboards protected by an email check against the dashboard's allowed domains.
* Access by 6-digit code or magic link sent by email, valid for 24 hours.
* Deployment on Vercel's free plan.

### Out of scope

* Visual design of the admin area. Plain, functional forms and tables are enough.
* Mobile layouts for both the admin area and the public dashboards. Desktop only.
* User registration, passwords, OAuth and per-widget permissions.
* Integrations with Jira, Redmine or GA4, file uploads, PDF export and edit history.
* Draft and published versions of weekly data. Saved data is live on a published dashboard.

## Architecture

| Part | Choice | Notes |
| :---- | :---- | :---- |
| Application | Next.js (App Router, TypeScript), one project | Admin area on the project's Vercel address, for example sf-reports.vercel.app; admin-reports.sparkdsg.com can be attached later. A dashboard can also be served on its own domains by the same app: middleware reads the request's domain and shows the dashboard mapped to it. Every dashboard is also reachable at /d/[slug] on the Vercel address, so it works before any domain is set up. Server components and server actions; no separate API service. |
| Hosting | Vercel, Hobby (free) plan | One project for the admin area and all dashboards. Preview deployments per branch, production from main. A dashboard can get its own technical address on vercel.app (for example organogenesis-reports.vercel.app) and later a real domain such as reports.organogenesis.com, which the client points at Vercel with a CNAME record. Both are added to this one project. The free plan limits how many domains one project can have. |
| Database | Neon Postgres, free tier, added through the Vercel Marketplace | Drizzle ORM with versioned SQL migrations. Connection string in DATABASE_URL. |
| Email | Resend, free tier (100 emails a day) | PoC: no verified domain. Mail is sent from onboarding@resend.dev, and Resend then delivers only to the developer's own account email, so every code and link goes to that inbox. After the PoC we verify a domain with DNS or switch to SendGrid. All sending goes through one sendEmail() function so the provider can be swapped. |
| Sessions | Signed, HTTP-only cookie (JWT signed with jose) | No session table. The cookie holds the user or viewer email, the role, the dashboard ID for viewers, and the expiry. |
| UI | Tailwind CSS with a minimal component set | Charts are not required; hours are shown as numbers and a utilization bar. |

Vercel's Hobby plan is meant for personal, non-commercial use. That is acceptable for an internal PoC, but a client-facing production version should move to a paid plan or another host.

## Roles and access

### Admins

* An admin is a row in the users table. All admins have the same rights.
* Only emails on the admin domain list can be admins. The list is an environment variable, ADMIN_EMAIL_DOMAINS, set to sparkdsg.com.
* Superuser: the address in the SUPERUSER_EMAILS environment variable. A superuser can always sign in and has every admin right, even with an empty users table, and does not need an admin domain (so the developer's own address works). Superusers are not stored in the users table and can't be deleted in the admin area; they change only by changing the variable and redeploying. The superuser creates the first admins.
* Admins sign in at /admin/login with the same email code flow as viewers. An admin session lasts 7 days.

### Viewers

* Viewers have no account. Each dashboard has its own list of allowed email domains, for example organogenesis.com and sparkdsg.com.
* Viewer access is per dashboard. Access to one dashboard does not open another.
* Admins who are signed in can view any dashboard, including unpublished ones, without a viewer code.

### Email code flow

1. The visitor opens the dashboard's domain (or /d/[slug]) and is asked for their email.
2. The server checks that the dashboard is published and the email's domain is on its allowed list (for admins: the address is in the users table or SUPERUSER_EMAILS).
3. If it is, the server creates a 6-digit code and a random link token, stores their hashes with an expiry 24 hours ahead, and emails both.
4. The page shows the same message whatever the result ("If this email has access, we've sent a code"), so the allowed list can't be discovered by trying addresses.
5. The visitor enters the code or clicks the link. On success the code is marked used and a session cookie is set that expires when the code would have expired, at most 24 hours after it was sent.

Left out of the PoC and planned for production: rate limits on code requests and wrong attempts, and a cleanup job for expired codes. Expired and used codes are refused, so leftover rows do no harm.

## Admin area

### Users

* List all admins with email and last sign-in.
* Add an admin by email (the address must be on an admin domain) and delete an admin. There is no name, edit or deactivate step in the PoC.
* An admin can't delete themselves, and the last admin can't be deleted. Superusers appear in the list marked as Superuser, with no edit actions.

### Dashboards

* List dashboards with name, client, whether they are published, and last update.
* Create and edit: name, client name, URL slug, optional domains (a vercel.app alias, a real domain, or both), allowed viewer domains, and an optional logo URL. In the PoC each domain is added to the Vercel project by hand.
* A Published switch and a Delete button. New dashboards are unpublished, and an unpublished dashboard's public address shows "not available". Deleting removes the dashboard and its data.
* Preview any dashboard as viewers will see it.

### Widgets

* Each dashboard is created with all four widgets in a fixed order: Hours & Retainer, Status Updates, Releases, Reports & Documentation.
* The settings page has an on/off switch for each widget. A switched-off widget keeps its data and is hidden from viewers.

### Weekly entry for Hours and Status Updates

* The data screen for a dashboard has a week picker (ISO weeks, Monday to Sunday), defaulting to the current week, with previous and next buttons.
* For the chosen week, the screen shows the Hours and Status Updates forms. The Hours form also has the values for the month and quarter that the week's Monday falls in. One Save button stores both. Hours can be saved for a week that has no status update.
* Releases and Reports & Documentation are not weekly; they are edited as lists on /admin/dashboards/[id]/lists.
* Past weeks can be opened and corrected at any time.

## Widgets

The public dashboard shows the header, then one tab for each switched-on widget in the fixed order: Hours, Status, Releases, Reports. The first tab opens by default. The designs below come from the [Reporting Dashboard](https://docs.google.com/document/d/1GPd5QtCxyxJbx9eQ7caOC8buOmAWCam6CSFluAcbtgo/edit) document. Where a design and the written rules differ, the rules apply. The views to build to, with the current rules applied, are in [factory/design/expected](../factory/design/expected); [factory/design/README.md](../factory/design/README.md) lists them.

### Hours & Retainer Overview

* Entered per week, month and quarter: Development hours, Strategy & Design hours and total hours. Any of them can be left empty. Empty means "no data" and is shown as a dash, not as 0. An entered 0 is shown as 0. The form rejects a total that does not equal Development plus Strategy & Design hours. An empty category counts as 0 in this check, and an empty total is not checked.
* Entered per month: retainer hours purchased, additional approved hours, available, used and remaining. The data screen shows the month and quarter fields for the month and quarter that the chosen week's Monday falls in.
* Calculated: only utilization (used divided by available). The available, used and remaining values are entered by an admin.
* Month and quarter values are shown as entered. They are not calculated from the weeks.
* Public view: Week, Month and Quarter tabs with a period picker. The retainer block appears on the Month tab only.

Week tab design. Not used: the Custom tab and the From and To dates.

![Hours, Week tab: original design](../factory/design/reference/hours-week.png)

Month tab design. Not used: "Period to date" and the rollover row. Spark Dev is now Development, and Spark is Strategy & Design.

![Hours, Month tab: original design](../factory/design/reference/hours-month.png)

Quarter tab design. Not used: "Period to date" and the monthly breakdown.

![Hours, Quarter tab: original design](../factory/design/reference/hours-quarter.png)

### Status Updates & Planned Work

* Entered per week: three text fields, Completed, In progress and Planned, with one bullet per line. In a status update, one or two fields can be empty, but not all three; emptying all three fields of an existing update is refused. A week with no status update yet can save all three status fields empty and save Hours only, writing no status row. Links can be written as [title](url) and must be absolute http or https URLs.
* Public view: the selected week, defaulting to the latest week with data, with a week picker for earlier weeks. An empty field shows "No updates" under its heading, and a week with no status data shows "No update for this week.".

Design. Not used: the Weekly and Monthly tabs. The sections are Completed, In progress and Planned.

![Status Updates: original design](../factory/design/reference/status.png)

### Releases

* Each release has a website, a date and a short description. Admins add, edit and delete releases in the Releases list; releases are not tied to a week.
* Public view: Upcoming (date after today), In Progress (dated today) and Completed (date before today) lists, sorted by date. Today's date is taken in Eastern Time (ET).

Design. Not used: the filter and the documentation link. Releases are grouped as Upcoming, In Progress and Completed.

![Releases: original design](../factory/design/reference/releases.png)

### Reports & Documentation

* Each item has a title, a URL and a report date and is added, edited or deleted in the Reports list. Both http and https links are allowed, and the PoC does not validate links.
* Public view: one list with the report date of each item, newest first. Links open in a new tab and are not marked as external; the linked documents keep their own sharing settings.

Design. Not used: the file type and "External link" labels. Each item shows its report date.

![Reports: original design](../factory/design/reference/reports.png)

## Data model

| Table | Columns |
| :---- | :---- |
| users | id, email (unique), last_login_at, created_at |
| dashboards | id, slug (unique), name, client_name, logo_url, domains (text array of vercel.app aliases and real domains, each unique across dashboards), allowed_domains (text array), published (boolean), enabled_widgets (text array of hours, status, releases, reports; all four by default, shown in that fixed order), created_at, updated_at |
| widget_weeks | id, dashboard_id, widget_type (hours or status), week_start (date, a Monday), data (JSONB), updated_at; unique on dashboard_id, widget_type and week_start |
| widget_months | id, dashboard_id, month (date, first of month), development, strategy_design, total, retainer_purchased, additional_approved, available, used, remaining; unique on dashboard_id and month; used by the Hours widget only |
| widget_quarters | id, dashboard_id, quarter (date, first day of quarter), development, strategy_design, total; unique on dashboard_id and quarter; used by the Hours widget only |
| releases | id, dashboard_id, website, release_date, description |
| report_links | id, dashboard_id, title, url, report_date, created_at |
| access_codes | id, email, dashboard_id (empty for admin sign-in), code_hash, token_hash, expires_at, used_at, created_at |

widget_weeks.data holds {"development": number or null, "strategy_design": number or null, "total": number or null} for Hours, and {"completed": [], "in_progress": [], "planned": []} for Status Updates. Each of the two weekly types has a Zod schema that validates this field on save.

## Routes

| Route | Purpose |
| :---- | :---- |
| /admin | Admin landing page after sign-in (redirects to /admin/login without a session) |
| /admin/login | Admin email and code entry |
| /admin/dashboards | Dashboard list, create |
| /admin/dashboards/[id] | Settings, allowed domains, widget switches, Published switch, delete |
| /admin/dashboards/[id]/lists | Releases and Reports & Documentation lists |
| /admin/dashboards/[id]/data?week=YYYY-MM-DD | Weekly entry for Hours and Status Updates |
| /admin/users | Admin user management |
| /d/[slug] | Public dashboard on the Vercel address (works without any domain setup), or the email form when there is no session. On a dashboard's own domain, / serves the mapped dashboard and /verify the code entry. |
| /d/[slug]/verify | Code entry |
| /auth/magic?token=… | Magic link handler for viewers and admins |

## Configuration

* DATABASE_URL: Neon connection string, set by the Vercel integration.
* SESSION_SECRET: random 32-byte secret for signing cookies.
* RESEND_API_KEY and EMAIL_FROM: Resend key and sender address (onboarding@resend.dev in the PoC). EMAIL_DEV_REDIRECT: in the PoC, the developer's email. All codes and links are sent there, with the intended recipient in the subject line, so the developer can pass them on during demos.
* ADMIN_EMAIL_DOMAINS: comma-separated, sparkdsg.com.
* SUPERUSER_EMAILS: comma-separated superuser addresses, for example the developer's email.
* ADMIN_URL: the project's Vercel address in the PoC (for example https://sf-reports.vercel.app), later https://admin-reports.sparkdsg.com. Viewer magic links use the dashboard's own domain if it has one, otherwise ADMIN_URL/d/[slug]. Session cookies are set per domain, and a viewer cookie names the one dashboard it opens.

## Acceptance criteria

Acceptance criteria are kept per ticket in [docs/tickets.md](tickets.md).

## Decisions

* Viewer access is by email domain only. Individual addresses (for example a contractor on gmail.com) are not supported.
* Email: the PoC uses Resend without a verified domain. After the PoC we verify a sending domain in Resend (and decide who manages its DNS) or move to SendGrid.
* Retainers are tracked in hours only. Money amounts are not supported.
* Admin sessions last 7 days. Viewer sessions last at most 24 hours.
* The app uses Eastern Time (ET) for today's date.
* Hours values are entered by admins for each week, month and quarter. Only utilization is calculated; its decimal places, rounding and agreed examples are left for the next version.
