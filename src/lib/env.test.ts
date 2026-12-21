import { describe, expect, it } from "vitest";
import { serverEnv } from "./env";

const base = {
  DATABASE_URL: "postgres://user:pass@localhost/db",
  SESSION_SECRET: "x".repeat(32),
};

describe("serverEnv", () => {
  it("splits and lower-cases comma-separated lists", () => {
    const env = serverEnv({ ...base, ADMIN_EMAIL_DOMAINS: "SparkDSG.com, example.org ," });
    expect(env.ADMIN_EMAIL_DOMAINS).toEqual(["sparkdsg.com", "example.org"]);
    expect(env.SUPERUSER_EMAILS).toEqual([]);
  });

  it("rejects a short session secret", () => {
    expect(() => serverEnv({ ...base, SESSION_SECRET: "short" })).toThrow();
  });
});
