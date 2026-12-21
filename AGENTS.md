# Rules for AI agents (Claude Code, Cursor, OpenCode) in dashboard-poc-2

Read this file, `docs/spec.md` and the ticket you are working on in `docs/tickets.md` before changing
anything.

## What this repository is

The Reporting Dashboard PoC: one Next.js (App Router, TypeScript) application with two parts.

- **Admin area** (`/admin`): admins (and superusers from `SUPERUSER_EMAILS`) sign in with an email code or
  magic link, manage admin users and dashboards, enter Hours and Status Updates week by week, and keep the
  Releases and Reports lists.
- **Public dashboards** (`/d/[slug]`, or a dashboard's own domain): read-only pages that viewers open after
  confirming an email whose domain is on the dashboard's allowed list.

Stack: Next.js on Vercel, Neon Postgres through Drizzle, email through Resend, Tailwind CSS, Zod, Vitest,
Biome. The behaviour, tables, routes and settings are in `docs/spec.md`; the work is split into tickets
RD-01 to RD-14 and a final check in `docs/tickets.md` (one GitHub issue each).

## Layout

| Path | Role |
|---|---|
| `src/app/` | Routes (App Router). Admin pages under `src/app/admin/`, public pages under `src/app/d/[slug]/`. |
| `src/db/schema.ts` | All tables (Drizzle). The only place where table shapes are defined. |
| `src/db/index.ts` | `getDb()`: the Neon client, created on first use. |
| `drizzle/` | Generated SQL migrations (`pnpm db:generate`). Committed; never edited by hand. |
| `src/lib/env.ts` | `serverEnv()`: the parsed environment. Every variable is in `.env.example`. |
| `src/lib/` | Server-side modules: email, sessions, access codes, utilization, and so on. |
| `docs/` | `spec.md` (technical specification), `tickets.md` (tickets with acceptance criteria). |
| `factory/` | The issue → PR loop. Do not edit. |
| `factory/previous.md` | What to reuse from the previous version of the app. Its code is in `.factory/previous/src` when the factory runs. |
| `factory/design/` | What the public dashboard should look like. Start with its `README.md`. Do not edit. |

## Applies to every ticket

- Desktop only. The admin area uses plain, functional styling.
- Every /admin page except the login page needs an admin session; without one it redirects to /admin/login.
- Unauthenticated users and users without project access cannot read protected reporting data.
- Changing the dashboard URL or record ID must not give access to another project's current or historical data.
- Deleting anything asks for confirmation first.
- Form errors show next to the field, and nothing is saved while a form has errors.
- An empty list shows a short message, such as 'No releases yet'.
- Text entered by admins is shown as text, not HTML, and links open in a new tab.
- A ticket is done when its acceptance criteria pass on a preview deployment.
- After Phase 5, check all four modules together: an admin saves and edits data, and a Viewer sees the saved changes and earlier periods.

## Rules

- Public dashboard pages are built to the views in `factory/design/expected`. Where a picture and
  `docs/spec.md` differ, `docs/spec.md` wins. Use the colours in `src/app/globals.css`, not new ones.
- Hours values are entered by admins and shown as saved. Never calculate a total, month, quarter or
  retainer value; only utilization is calculated.
- "Today" is the date in Eastern Time (`America/New_York`), never the server's or UTC date.
- TypeScript strict, ESM only. Formatting and lint: Biome (`pnpm lint`, `pnpm format`).
- Scripts: `pnpm lint`, `pnpm typecheck`, `pnpm test` (Vitest, tests in `src/**/*.test.ts`), `pnpm build`.
  `factory/check.sh` runs them all and must pass before you finish.
- Server components and server actions; no separate API service. Validate every form and server action
  input with Zod, and define each shape once (for example the weekly data schemas in docs/spec.md).
- Database changes: edit `src/db/schema.ts`, run `pnpm db:generate`, commit the new files in `drizzle/`.
  Never edit generated migrations. Code must not need a database to build (`next build` runs without
  `DATABASE_URL`); read the environment through `serverEnv()` at request time, not at import time.
- Access control on the server, not only in the UI: every admin page and server action checks the admin
  session; public pages check that the dashboard is published and that the viewer session belongs to it.
- Unit-test the logic that can go wrong (sessions and codes, access checks, utilization, total checks,
  release groups, week, month and quarter boundaries). External services (Resend, Neon) are mocked in unit tests.
- Dependencies: prefer what is already used (Next.js, React, Drizzle, Neon, Zod, Tailwind, Vitest,
  Biome). The spec names `resend` and `jose`. Add anything else only with a reason in the summary.
- Secrets only from environment variables; add each new one to `.env.example` and docs/spec.md
  "Configuration".
- When behaviour, tables, routes or settings change, update docs/spec.md in the same PR.
- Do not run `git commit`, `git push`, `git checkout`, `git stash` or create branches: the factory does it.
- Do not edit `.github/`, `factory/`, `AGENTS.md`, `CLAUDE.md` or any `.env` file unless the issue says so.
- If you need a decision only a person can make, write `.factory/question.md` (what you need, options,
  your recommendation) and stop. Decide smaller things yourself and list them in `.factory/summary.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
