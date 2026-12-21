import { z } from "zod";

const list = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );

/** Server environment variables. Every variable is documented in .env.example and docs/spec.md. */
export const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  RESEND_API_KEY: z.string().default(""),
  EMAIL_FROM: z.string().default("onboarding@resend.dev"),
  EMAIL_DEV_REDIRECT: z.string().default(""),
  ADMIN_EMAIL_DOMAINS: list,
  SUPERUSER_EMAILS: list,
  ADMIN_URL: z.string().url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof envSchema>;

let cached: ServerEnv | undefined;

/** Parses process.env on first use (not at import time, so `next build` works without secrets). */
export function serverEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  if (source !== process.env) return envSchema.parse(source);
  cached ??= envSchema.parse(source);
  return cached;
}
