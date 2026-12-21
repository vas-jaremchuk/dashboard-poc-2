# Reusing the previous version

The code of the previous version (`dashboard-poc`, RD-01 to RD-14 finished) is in `.factory/previous/src`
while the factory runs. Its paths are the same as here: `.factory/previous/src/lib/email.ts` is the old
`src/lib/email.ts`. It is git-ignored, so searches may skip it; open the files by path.

It was built to older rules. **`docs/spec.md`, `docs/tickets.md` and `AGENTS.md` win over the old code and
its comments and tests.**

## How to use it

- Start from the old file when the table below says so: copy it with its test, then change what the new
  rules need. Do not rewrite working code only to make it different.
- Take only what the current ticket needs. Later tickets bring their own parts.
- Change old tests to the new rules. Do not keep a test that checks an old rule.
- Never import from `.factory/`. Do not copy anything into `docs/`, `factory/` or `drizzle/`; generate the
  migration with `pnpm db:generate`.
- Say in `.factory/summary.md` which files came from the previous version and what you changed.

## By ticket

Paths are under `.factory/previous/src/`.

| Ticket | Start from | Change for the new rules |
|---|---|---|
| RD-01 | `db/schema.ts` | `widget_months` gets development, strategy_design, total, available, used and remaining. Add `widget_quarters`. `report_links` gets `report_date` |
| RD-02 | `lib/email.ts` | Nothing known. Needs the `resend` package |
| RD-03 | `lib/session.ts` (admin part), `lib/access-codes.ts`, `lib/admin-auth.ts`, `lib/auth-*.ts`, `app/admin/login/`, `app/admin/(protected)/layout.tsx`, `actions.ts` and `page.tsx`, `app/auth/magic/` (admin part) | **Signed-in check, see below.** Needs the `jose` package |
| RD-04 | `lib/admin-users.ts`, `app/admin/(protected)/users/` | Test that a deleted admin's next request is refused |
| RD-05 | `lib/dashboards.ts`, `lib/dashboard-messages.ts`, `lib/widgets.ts`, `app/admin/(protected)/dashboards/` without `[id]/data` and `[id]/lists` | Leave the `domains` field and its functions for RD-09 |
| RD-06 | `lib/weeks.ts`, `lib/weekly-data.ts`, `app/admin/(protected)/dashboards/[id]/data/` | The current week comes from today in Eastern Time, not UTC. The Hours and Status fields come in RD-10 and RD-12 |
| RD-07 | `lib/public-dashboard.ts`, `app/d/[slug]/page.tsx`, `widgets.tsx` | One tab per switched-on widget instead of all widgets stacked, and the new design. Do not load data for a visitor who may not see it |
| RD-08 | `lib/viewer-auth.ts`, `lib/session.ts` (viewer part), `app/d/[slug]/actions.ts`, `state.ts`, `viewer-access.tsx`, `verify/`, `app/auth/magic/` (viewer part) | **Signed-in check, see below** |
| RD-09 | `proxy.ts`, the domain functions in `lib/dashboards.ts`, the domains field in `dashboard-forms.tsx` | Nothing known |
| RD-10 | `lib/weekly-data.ts`, `weekly-data-form.tsx` | Total for the week; the same three fields for the month and the quarter; available, used and remaining. Total check. Remaining can be negative. Keep the single atomic save |
| RD-11 | `lib/hours-data.ts`, the period lists and default period in `lib/hours.ts`, `hours-widget.tsx` | **Do not take the calculations** (`weekTotal`, `monthHours`, `quarterHours`, the sums in `retainerSummary`) or "Partial data". Show saved values; calculate only utilization. New design |
| RD-12 | `lib/status*.ts`, `status-widget.tsx`, the status fields in `lib/weekly-data.ts` | Refuse a save that empties all three fields of an existing update. Write no status row for a week without an update. An empty field shows "No updates", not a dash. New design |
| RD-13 | `lib/releases.ts`, `lists/` (releases part), `releases-widget.tsx` | Three groups: the old code puts today in Completed and uses the UTC date. New design |
| RD-14 | `lib/report-links.ts`, `lists/` (reports part), `reports-widget.tsx` | Required report date, shown and used for the order. Allow http and https without validating the link; the old code accepts only https. New design |
| Final check | The old tests, for ideas | The old tests replace the database with stubs; this one runs on a real Postgres |

## Signed-in check: a known gap in the old code

The old sessions trust the signed cookie until it expires, so people keep access after losing it. The new
tickets do not allow that:

- **Admins (RD-03, RD-04):** `getAdminSession()` checks only the cookie. A deleted admin stays signed in for
  up to 7 days and still sees every dashboard as a preview. Check on every request that the email is in
  the `users` table or `SUPERUSER_EMAILS`, in this one function, so pages and actions all use it.
- **Viewers (RD-08):** `resolvePublicDashboardView()` compares only the dashboard ID. Also check that the
  viewer's email domain is still on the dashboard's allowed list. Use the same check in
  `verify/page.tsx`; otherwise a viewer who lost access is redirected back and cannot enter a new code.
