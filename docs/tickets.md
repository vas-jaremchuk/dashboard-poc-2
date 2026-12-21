# Reporting Dashboard PoC: tickets

> Copied from the [Tickets tab](https://docs.google.com/document/d/1vdqp0fhhwwgVKVqQoyxOkm_5PWYtvrVqPTd44347QyQ/edit?tab=t.q2a169aibsso) of the specification document on 22 Dec 2026. The factory issues are in `factory/issues.json`; keep the three in step when a ticket changes.

Tickets for the PoC in build order. Details such as tables, routes and environment variables are in [docs/spec.md](spec.md).

## Applies to every ticket

* Desktop only. The admin area uses plain, functional styling.
* Every /admin page except the login page needs an admin session; without one it redirects to /admin/login.
* Unauthenticated users and users without project access cannot read protected reporting data.
* Changing the dashboard URL or record ID must not give access to another project's current or historical data.
* Deleting anything asks for confirmation first.
* Form errors show next to the field, and nothing is saved while a form has errors.
* An empty list shows a short message, such as 'No releases yet'.
* Text entered by admins is shown as text, not HTML, and links open in a new tab.
* A ticket is done when its acceptance criteria pass on a preview deployment.
* After Phase 5, check all four modules together: an admin saves and edits data, and a Viewer sees the saved changes and earlier periods.

## Phase 1: Foundation

### RD-01 Project setup and deployment pipeline

Create the Next.js (App Router, TypeScript) repository, the Vercel project, and the Neon Postgres database through the Vercel Marketplace. Add Drizzle with the first migration, Tailwind, linting and type checks.

**Acceptance criteria**

* The app deploys to the project's vercel.app address from main, and every branch gets a preview deployment.
* Migrations run against Neon with one command.
* Lint and type checks run on every pull request.

### RD-02 Email sending service

Add one sendEmail() function that wraps Resend, with a simple sign-in email template. In the PoC, mail is sent from onboarding@resend.dev, and when EMAIL_DEV_REDIRECT is set every message goes to that address with the intended recipient in the subject line.

Depends on: RD-01

**Acceptance criteria**

* All email in the app goes through sendEmail().
* With EMAIL_DEV_REDIRECT set, the message goes to that address and the subject shows the intended recipient.
* A failed send is logged and returns a general error, not a stack trace.

**Testing**

Unit tests with Resend mocked are enough for this ticket. Real delivery is tested later, as part of the admin login (RD-03) and viewer access (RD-08), once there are admins and viewers to send to.

## Phase 2: Admin access

### RD-03 Admin login, logout and route protection

Build /admin/login: the admin enters an email; if it is in the users table or in SUPERUSER_EMAILS, the app emails a magic link and a 6-digit code. Codes and link tokens are stored hashed, expire after 24 hours and work once. Sign-in sets a signed, HTTP-only session cookie for 7 days. Add the admin layout with navigation (Dashboards, Users), the signed-in email and a Logout button.

Depends on: RD-01, RD-02

**Acceptance criteria**

* An allowed email gets one email with a link and a code (in the PoC it arrives in the developer's inbox through EMAIL_DEV_REDIRECT); any other email gets nothing, and the page shows the same message either way.
* The link or the code signs the admin in once; reuse or use after 24 hours is refused.
* A superuser can sign in with an empty users table and without an @sparkdsg.com address.
* The session lasts 7 days, and Logout ends it.

### RD-04 Admin users: add and delete by email

Build /admin/users: a list of admins with email and last sign-in, a form to add an admin by email, and a delete action. Superusers appear in the list marked Superuser, with no actions.

Depends on: RD-03

**Acceptance criteria**

* An admin can add a user by email; only addresses on ADMIN_EMAIL_DOMAINS (sparkdsg.com) are accepted, and duplicates are refused.
* A deleted user can no longer sign in, and an admin can't delete themselves or the last admin.
* Check users who are already signed in: After an admin is deleted, their next request for admin data is blocked, even if they are already signed in. The same applies when a dashboard is "unpublished" if it's applicable
* Superusers are listed as Superuser and can't be deleted.

## Phase 3: Dashboard management

### RD-05 Dashboards: list, create, edit, publish and delete

Build /admin/dashboards and the dashboard settings page. Fields: name, client name, URL slug, allowed viewer email domains and an optional logo URL. The settings page has a Published switch, an on/off switch for each of the four widgets, and a Delete button. A new dashboard is unpublished and gets all four widgets, switched on, in a fixed order: Hours & Retainer, Status Updates, Releases, Reports & Documentation.

Depends on: RD-03

**Acceptance criteria**

* An admin can create, edit and delete dashboards, and the slug is unique and URL-safe.
* Allowed viewer domains are stored lower-case without @.
* Viewers can open only published dashboards; unpublished ones show 'not available'.
* After a dashboard is unpublished, the next Viewer request for its data is blocked, even if the Viewer is already signed in.
* A switched-off widget keeps its data and is hidden from viewers.

### RD-06 Weekly data entry screen

Build /admin/dashboards/[id]/data?week=YYYY-MM-DD: a week picker (ISO weeks, Monday to Sunday) with previous and next buttons, defaulting to the current week, and the Hours and Status Updates forms (RD-10, RD-12) with one Save button. Releases and Reports are lists on their own page and are not part of this screen.

Depends on: RD-05

**Acceptance criteria**

* The page opens on the current week, previous and next move one week, and the URL keeps the chosen week.
* Save stores the Hours and Status Updates sections together.
* Check the shared Save after RD-10 and RD-12 are ready.
* Hours can be saved for a week that has no status update.
* Past weeks can be opened and corrected.

## Phase 4: Public dashboard

### RD-07 Public dashboard page

Build /d/[slug]: a header with the dashboard name, client name and logo, then one tab for each switched-on widget in the fixed order. The designs are in the Widgets section of [docs/spec.md](spec.md). Signed-in admins can open any dashboard, including unpublished ones, with a 'Preview' banner.

Depends on: RD-05

**Acceptance criteria**

* A viewer with access (RD-08) sees the published dashboard with only its switched-on widgets.
* A signed-in admin sees any dashboard with a Preview banner, without a viewer code.
* The first tab opens by default, and a switched-off widget has no tab.
* The header and tabs match the views in factory/design/expected.

### RD-08 Viewer access by email code and magic link

On a dashboard without a viewer session, ask for an email. If the email's domain is on the dashboard's allowed list and the dashboard is published, send a 6-digit code and a magic link, both valid for 24 hours. The link uses the dashboard's own domain if it has one, otherwise /d/[slug]. The viewer cookie names the one dashboard it opens.

An allowed domain lets people in even if they were not invited. The same email domain can be in the allowed list for several project dashboards.

Depends on: RD-02, RD-07

**Acceptance criteria**

* An allowed email gets one email with a link and a code (in the PoC it arrives in the developer's inbox through EMAIL_DEV_REDIRECT); any other email gets nothing, and the page shows the same message either way.
* The link or the code opens the dashboard once; reuse or use after 24 hours is refused.
* The viewer session ends at most 24 hours after the code was sent.
* A session for one dashboard does not open another dashboard.
* After a Viewer loses access, their next request for that dashboard's data is blocked, even if they are already signed in.

### RD-09 Dashboard domains

Add a domains list to the dashboard settings (a vercel.app alias, a real domain, or both). Middleware maps the request's domain to its dashboard and shows it at /. In the PoC each domain is added to the Vercel project by hand.

Depends on: RD-07, RD-08

**Acceptance criteria**

* A domain can belong to only one dashboard.
* Opening a dashboard's domain shows that dashboard at /, with the same viewer access as /d/[slug].

## Phase 5: Widgets

### RD-10 Hours: weekly, monthly and quarterly entry

Add the Hours section to the weekly data screen: Development hours, Strategy & Design hours and total hours, each optional. Below them, the same three fields for the month and for the quarter that the chosen week's Monday falls in, and the retainer fields (hours purchased, additional approved hours, available, used, remaining) for that month. Admins enter prepared values; the app does not calculate them.

Depends on: RD-06

**Acceptance criteria**

* All fields accept non-negative numbers (remaining can also be negative), and an empty field is stored as no data, not 0.
* For each week, month and quarter, total hours must equal Development plus Strategy & Design hours. Otherwise the form shows an error next to the total and nothing is saved. An empty category counts as 0 in this check, and an empty total is not checked.
* Month and retainer values are saved for the month of the chosen week and show again in every week of that month. Quarter values work the same way for the quarter.

### RD-11 Hours: utilization and public view

Show the saved Hours values for each week, month and quarter as entered; months and quarters are not calculated from weeks. The app calculates only utilization. The Hours widget has Week, Month and Quarter tabs and a period picker. The Month tab also shows the retainer block with a utilization bar.

Depends on: RD-07, RD-10

**Acceptance criteria**

* Month and quarter values are shown as entered, even when they differ from the sum of the weeks.
* Unit tests cover utilization with a normal value, with available at 0 or missing, and with a result above 100%.
* An entered 0 shows as 0, and empty values show as a dash.
* Utilization is used divided by available, is empty when available is 0 or missing, and can go above 100%; remaining can be negative.
* The retainer block appears on the Month tab only, and the picker opens on the latest period with data.
* The public view matches the hours-* views in factory/design/expected.

### RD-12 Status Updates: entry and public view

Add the Status section to the weekly data screen: three text areas (Completed, In progress, Planned), one item per line, with [title](url) links allowed. On the public dashboard, show the selected week's three lists with a week picker.

Depends on: RD-06, RD-07

**Acceptance criteria**

* Each non-empty line is saved as one item, and only http and https links are accepted.
* A status update can be saved with one or two empty fields, but not when all three are empty. If the week has no status update yet, all three can stay empty and only the Hours are saved.
* The public view opens on the latest week with data and can show any earlier week; a week with no data shows 'No update for this week'.
* Check the Viewer view with one and with two empty fields: each empty field (Completed, In progress or Planned) shows 'No updates' under its heading, and filled fields show their saved items and links.
* The public view matches the status* views in factory/design/expected.

### RD-13 Releases: list and public view

Add a Releases list to the dashboard's admin lists page (/admin/dashboards/[id]/lists) with add, edit and delete. Each release has a website, a date and a short description. On the public dashboard, a release dated after today is Upcoming, today is In Progress, and earlier is Completed.

Depends on: RD-05, RD-07

**Acceptance criteria**

* Admins can add, edit and delete releases, and all three fields are required.
* Today's date is taken in Eastern Time (ET).
* Changing a release date, forward or back, moves the release to the right group and the right place in the order.
* The public view shows Upcoming (earliest first), In Progress (dated today) and Completed (latest first).
* The public view matches the releases* views in factory/design/expected.

### RD-14 Reports & Documentation: list and public view

Add a Reports list to the same admin lists page with add, edit and delete. Each link has a title, a URL and a report date. The public dashboard shows all links with their report dates, newest first.

Depends on: RD-05, RD-07

**Acceptance criteria**

* Admins can add, edit and delete links; title, URL and report date are required. Both http and https links are allowed, and the PoC does not validate links.
* Links open in a new tab and are not marked as external.
* The public view lists all links and shows the report date of each, newest first.
* The public view matches the reports* views in factory/design/expected.

## After Phase 5

### Final check: all four modules together

This is the last rule under "Applies to every ticket", written as a task so that the factory does it.

Check all four modules together, on the finished app: an admin saves and edits data, and a Viewer sees the saved changes and earlier periods. Fix what does not work.

Depends on: RD-04, RD-06, RD-09, RD-10, RD-11, RD-12, RD-13, RD-14

**Acceptance criteria**

* An automated test saves and then edits Hours, a status update, a release and a report link for one dashboard, and reads them back as the public dashboard shows them, including an earlier week, month and quarter.
* The test checks that a Viewer of one dashboard, a signed-out visitor, a Viewer whose dashboard was unpublished and a deleted admin cannot read or change that data.
* The same flow is checked by a person on a preview deployment.
