import { describe, expect, it, vi } from "vitest";
import type { AccessCodeRecord } from "./access-codes";
import {
  type AdminAuthDeps,
  isAllowedAdminEmail,
  requestAdminSignIn,
  signInAdminWithCode,
  signInAdminWithMagicToken,
} from "./admin-auth";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE, INVALID_LINK_MESSAGE } from "./auth-messages";

const NOW = new Date("2026-12-20T10:00:00.000Z");
const EXPIRES_AT = new Date("2026-12-21T10:00:00.000Z");
const ADMIN_URL = "https://sf-reports.vercel.app";

function makeDeps(overrides: Partial<AdminAuthDeps> = {}): AdminAuthDeps {
  return {
    superuserEmails: [],
    adminUrl: ADMIN_URL,
    now: () => NOW,
    userExists: vi.fn(async () => false),
    createAccessCode: vi.fn(async () => ({ code: "123456", token: "token-abc", expiresAt: EXPIRES_AT })),
    consumeAccessCode: vi.fn(async () => null),
    consumeAccessToken: vi.fn(async () => null),
    sendSignInEmail: vi.fn(async () => ({ ok: true as const, id: "email_1" })),
    recordSignIn: vi.fn(async () => {}),
    ...overrides,
  };
}

function accessCodeRecord(overrides: Partial<AccessCodeRecord> = {}): AccessCodeRecord {
  return {
    id: "row-1",
    email: "admin@sparkdsg.com",
    dashboardId: null,
    expiresAt: EXPIRES_AT,
    usedAt: NOW,
    ...overrides,
  };
}

describe("isAllowedAdminEmail", () => {
  it("allows a row in the users table", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true) });

    await expect(isAllowedAdminEmail(" Admin@SparkDSG.com ", deps)).resolves.toBe(true);
    expect(deps.userExists).toHaveBeenCalledWith("admin@sparkdsg.com");
  });

  it("allows a superuser without a users row and without an admin domain", async () => {
    const deps = makeDeps({ superuserEmails: ["dev@gmail.com"] });

    await expect(isAllowedAdminEmail("Dev@Gmail.com", deps)).resolves.toBe(true);
    expect(deps.userExists).not.toHaveBeenCalled();
  });

  it("refuses an address that is neither a superuser nor a user", async () => {
    const deps = makeDeps();

    await expect(isAllowedAdminEmail("stranger@example.com", deps)).resolves.toBe(false);
  });

  it("refuses an empty address without querying the database", async () => {
    const deps = makeDeps();

    await expect(isAllowedAdminEmail("   ", deps)).resolves.toBe(false);
    expect(deps.userExists).not.toHaveBeenCalled();
  });
});

describe("requestAdminSignIn", () => {
  it("creates one code and sends one email with the code and magic link", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true) });

    const result = await requestAdminSignIn(" Admin@SparkDSG.com ", deps);

    expect(result).toEqual({ ok: true });
    expect(deps.userExists).toHaveBeenCalledWith("admin@sparkdsg.com");
    expect(deps.createAccessCode).toHaveBeenCalledTimes(1);
    expect(deps.createAccessCode).toHaveBeenCalledWith({
      email: "admin@sparkdsg.com",
      dashboardId: null,
      now: NOW,
    });
    expect(deps.sendSignInEmail).toHaveBeenCalledTimes(1);
    expect(deps.sendSignInEmail).toHaveBeenCalledWith({
      to: "admin@sparkdsg.com",
      code: "123456",
      magicLink: `${ADMIN_URL}/auth/magic?token=token-abc`,
    });
  });

  it("sends to a superuser with an empty users table", async () => {
    const deps = makeDeps({ superuserEmails: ["developer@gmail.com"] });

    const result = await requestAdminSignIn("developer@gmail.com", deps);

    expect(result).toEqual({ ok: true });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "developer@gmail.com" }));
  });

  it("creates and sends nothing for an unknown address, with the same result", async () => {
    const deps = makeDeps();

    const result = await requestAdminSignIn("stranger@example.com", deps);

    expect(result).toEqual({ ok: true });
    expect(deps.createAccessCode).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("returns a field error for an invalid address without sending", async () => {
    const deps = makeDeps();

    const result = await requestAdminSignIn("not-an-email", deps);

    expect(result).toEqual({ ok: false, fieldError: INVALID_EMAIL_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.createAccessCode).not.toHaveBeenCalled();
    expect(deps.sendSignInEmail).not.toHaveBeenCalled();
  });

  it("still reports the same success when the email provider fails", async () => {
    const deps = makeDeps({
      userExists: vi.fn(async () => true),
      sendSignInEmail: vi.fn(async () => ({ ok: false as const, error: "Could not send email." })),
    });

    const result = await requestAdminSignIn("admin@sparkdsg.com", deps);

    expect(result).toEqual({ ok: true });
    expect(deps.createAccessCode).toHaveBeenCalledTimes(1);
    expect(deps.sendSignInEmail).toHaveBeenCalledTimes(1);
  });

  it("builds the magic link from ADMIN_URL without doubling slashes", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true), adminUrl: `${ADMIN_URL}/` });

    await requestAdminSignIn("admin@sparkdsg.com", deps);

    expect(deps.sendSignInEmail).toHaveBeenCalledWith(
      expect.objectContaining({ magicLink: `${ADMIN_URL}/auth/magic?token=token-abc` }),
    );
  });
});

describe("signInAdminWithCode", () => {
  it("signs in once and records the sign-in", async () => {
    const deps = makeDeps({
      userExists: vi.fn(async () => true),
      consumeAccessCode: vi.fn(async () => accessCodeRecord()),
    });

    const result = await signInAdminWithCode({ email: " Admin@SparkDSG.com ", code: " 123456 " }, deps);

    expect(result).toEqual({ ok: true, email: "admin@sparkdsg.com" });
    expect(deps.consumeAccessCode).toHaveBeenCalledWith({
      email: "admin@sparkdsg.com",
      code: "123456",
      dashboardId: null,
      now: NOW,
    });
    expect(deps.recordSignIn).toHaveBeenCalledWith("admin@sparkdsg.com", NOW);
  });

  it("refuses a code that was already used, is wrong or has expired", async () => {
    const deps = makeDeps({
      userExists: vi.fn(async () => true),
      consumeAccessCode: vi.fn(async () => null),
    });

    const result = await signInAdminWithCode({ email: "admin@sparkdsg.com", code: "123456" }, deps);

    expect(result).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(deps.recordSignIn).not.toHaveBeenCalled();
  });

  it("refuses a pending code once the user has been deleted", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => false) });

    const result = await signInAdminWithCode({ email: "deleted@sparkdsg.com", code: "123456" }, deps);

    expect(result).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(deps.consumeAccessCode).not.toHaveBeenCalled();
    expect(deps.recordSignIn).not.toHaveBeenCalled();
  });

  it("accepts a superuser without a users row", async () => {
    const deps = makeDeps({
      superuserEmails: ["dev@gmail.com"],
      consumeAccessCode: vi.fn(async () => accessCodeRecord({ email: "dev@gmail.com" })),
    });

    const result = await signInAdminWithCode({ email: "dev@gmail.com", code: "123456" }, deps);

    expect(result).toEqual({ ok: true, email: "dev@gmail.com" });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.recordSignIn).toHaveBeenCalledWith("dev@gmail.com", NOW);
  });

  it("refuses a malformed code without querying the database", async () => {
    const deps = makeDeps();

    const result = await signInAdminWithCode({ email: "admin@sparkdsg.com", code: "12ab" }, deps);

    expect(result).toEqual({ ok: false, error: INVALID_CODE_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.consumeAccessCode).not.toHaveBeenCalled();
  });
});

describe("signInAdminWithMagicToken", () => {
  it("claims the token once and records the sign-in", async () => {
    const deps = makeDeps({
      userExists: vi.fn(async () => true),
      consumeAccessToken: vi.fn(async () => accessCodeRecord()),
    });

    const result = await signInAdminWithMagicToken(" token-abc ", deps);

    expect(result).toEqual({ ok: true, email: "admin@sparkdsg.com" });
    expect(deps.consumeAccessToken).toHaveBeenCalledWith({
      token: "token-abc",
      dashboardId: null,
      now: NOW,
    });
    expect(deps.recordSignIn).toHaveBeenCalledWith("admin@sparkdsg.com", NOW);
  });

  it("refuses a used, unknown or expired token", async () => {
    const deps = makeDeps({ consumeAccessToken: vi.fn(async () => null) });

    const result = await signInAdminWithMagicToken("stale-token", deps);

    expect(result).toEqual({ ok: false, error: INVALID_LINK_MESSAGE });
    expect(deps.recordSignIn).not.toHaveBeenCalled();
  });

  it("refuses an empty token without querying the database", async () => {
    const deps = makeDeps();

    const result = await signInAdminWithMagicToken("   ", deps);

    expect(result).toEqual({ ok: false, error: INVALID_LINK_MESSAGE });
    expect(deps.consumeAccessToken).not.toHaveBeenCalled();
  });

  it("refuses the link once the user has been deleted", async () => {
    const deps = makeDeps({
      userExists: vi.fn(async () => false),
      consumeAccessToken: vi.fn(async () => accessCodeRecord({ email: "deleted@sparkdsg.com" })),
    });

    const result = await signInAdminWithMagicToken("token-abc", deps);

    expect(result).toEqual({ ok: false, error: INVALID_LINK_MESSAGE });
    expect(deps.recordSignIn).not.toHaveBeenCalled();
  });
});
