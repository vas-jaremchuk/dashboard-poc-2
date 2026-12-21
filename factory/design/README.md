# Public dashboard design

Expected look of the public dashboard (`/d/[slug]`) for RD-07 and RD-11 to RD-14. Desktop only.

| Folder | What it holds |
|---|---|
| `expected/` | **Build to these.** Static HTML and a PNG (1280 px wide, 2x) of each view, with shared `styles.css` |
| `reference/` | Original concept images from the "Reporting Dashboard" Google Doc. Illustrative and partly out of date |
| `assets/` | Icons (SVG, `currentColor`) and a sample logo |

If a picture and the written rules in the specification or ticket differ, the written rules win.
All names, links and figures in `expected/` are sample data.

## Expected views

| View | Ticket | Shows |
|---|---|---|
| `hours-week`, `hours-month`, `hours-quarter` | RD-11 | The three period tabs. The retainer block is on Month only |
| `hours-month-empty-values` | RD-11 | Empty values as a dash; no available hours, so no utilization |
| `hours-month-overused` | RD-11 | Negative remaining, utilization above 100% with the bar capped at full, and an entered 0 |
| `status` | RD-12 | Completed, In progress, Planned |
| `status-empty-fields` | RD-12 | "No updates" under each empty heading |
| `status-no-update` | RD-12 | A week with no status update |
| `releases`, `releases-empty` | RD-13 | Upcoming, In Progress, Completed, with "today" being December 21, 2026 (ET) |
| `reports`, `reports-empty` | RD-14 | Links with report dates, newest first |

The header and widget tabs (RD-07) are on every view. Only switched-on widgets get a tab, in the order
Hours, Status, Releases, Reports, and the first tab opens by default. With no logo URL, show no image.

## What changed from the reference images

| Reference image | Expected view | Why |
|---|---|---|
| Custom tab, From and To dates | One period picker | Periods are whole weeks, months and quarters |
| Spark Dev, Spark | Development, Strategy & Design | Agreed labels |
| Rolled Over from September | Additional approved hours | Automated rollover is out of scope |
| Monthly Breakdown on Quarter | Removed | Not required; quarter values are entered by hand |
| "Period to date" | Removed | Unfinished-period labels are out of scope |
| Weekly and Monthly status tabs | Week picker only | Status is weekly |
| Status Update, Planned Work | Completed, In progress, Planned | Three status fields |
| All, Completed, Upcoming filter | Three groups | Releases are grouped by date; In Progress is new |
| "Release documentation" link | Removed; the website is the link | A release has a website, a date and a description |
| "PDF", "External link" and their icons | Report date only | No file types, and links are not marked as external |
| Clock and account icons, prototype footer | Removed | No function in the PoC |

## Choices made here, not in the reference images

- In Progress badge: blue, `#e6effb` with `#1f4f9c` text.
- Remaining is green at 0 or more and red below 0.
- Font: Inter, falling back to the system sans-serif font.
