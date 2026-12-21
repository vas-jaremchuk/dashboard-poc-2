# dashboard-poc-2

Reporting Dashboard PoC: an admin area where Spark admins manage dashboards and enter weekly data, and
published client dashboards that viewers open with an email code or magic link.

- **What it does:** [docs/spec.md](docs/spec.md) (technical specification)
- **How it's built, ticket by ticket:** [docs/tickets.md](docs/tickets.md) (RD-01 to RD-14 and a final check)
- **What the public dashboard looks like:** [factory/design/README.md](factory/design/README.md)
- **How the code is written by AI agents:** [factory/README.md](factory/README.md)
- **Rules for agents:** [AGENTS.md](AGENTS.md)

Stack: Next.js (App Router, TypeScript) on Vercel, Neon Postgres with Drizzle, Resend for email,
Tailwind CSS, Zod, Vitest, Biome.

## Run locally

```bash
corepack enable                # pnpm
factory/setup.sh               # pnpm install, .env.local from .env.example
pnpm dev                       # http://localhost:3000
factory/check.sh               # lint, typecheck, tests, build
```

Fill in `.env.local` (see `.env.example`). Pages that use the database need `DATABASE_URL`. The build
doesn't need it.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm lint` / `pnpm format` | Biome |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest (`src/**/*.test.ts`) |
| `pnpm db:generate` | SQL migration from `src/db/schema.ts` into `drizzle/` |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL` |
| `pnpm db:studio` | Drizzle Studio |

## Deploying (done once by a person, part of RD-01)

1. Import the GitHub repository into Vercel as a new project (framework: Next.js). Production deploys
   from `main`, and every branch gets a preview deployment.
2. In the Vercel project, add **Neon** from the Marketplace (Storage). It sets `DATABASE_URL` for all
   environments.
3. Add the other variables from `.env.example` in the project settings. `SESSION_SECRET` comes from
   `openssl rand -base64 32`, and `ADMIN_URL` is the project's vercel.app address.
4. Apply the migrations: `DATABASE_URL=... pnpm db:migrate`.
