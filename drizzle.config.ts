import { defineConfig } from "drizzle-kit";

// Migrations are generated from src/db/schema.ts into drizzle/ (committed) and applied with
// `pnpm db:migrate` against DATABASE_URL (Neon). See docs/spec.md, "Data model".
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
