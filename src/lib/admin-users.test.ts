import { describe, expect, it, vi } from "vitest";
import { isAllowedAdminEmail } from "./admin-auth";
import {
  type AdminUsersDeps,
  addAdminUser,
  deleteAdminUser,
  isAllowedAdminDomain,
  listAdminUsers,
} from "./admin-users";
import {
  ADMIN_DOMAIN_MESSAGE,
  ALREADY_ADMIN_MESSAGE,
  INVALID_EMAIL_MESSAGE,
  LAST_ADMIN_DELETE_MESSAGE,
  SELF_DELETE_MESSAGE,
  SUPERUSER_DELETE_MESSAGE,
  USER_NOT_FOUND_MESSAGE,
} from "./auth-messages";

const NOW = new Date("2026-12-20T10:00:00.000Z");
const NEW_DATE = new Date("2026-12-20T08:00:00.000Z");

function makeDeps(overrides: Partial<AdminUsersDeps> = {}): AdminUsersDeps {
  return {
    adminDomains: ["sparkdsg.com"],
    superuserEmails: ["dev@gmail.com"],
    now: () => NOW,
    listUsers: vi.fn(async () => []),
    userExists: vi.fn(async () => false),
    insertUser: vi.fn(async () => {}),
    deleteUserUnlessLast: vi.fn(async () => true),
    ...overrides,
  };
}

describe("isAllowedAdminDomain", () => {
  it("accepts an exact domain match, ignoring case and surrounding spaces", () => {
    expect(isAllowedAdminDomain(" Admin@SparkDSG.com ", ["sparkdsg.com"])).toBe(true);
  });

  it("accepts any domain in the configured list", () => {
    expect(isAllowedAdminDomain("admin@example.org", ["sparkdsg.com", "example.org"])).toBe(true);
  });

  it("refuses other domains, subdomains and lookalike suffixes", () => {
    expect(isAllowedAdminDomain("admin@gmail.com", ["sparkdsg.com"])).toBe(false);
    expect(isAllowedAdminDomain("admin@mail.sparkdsg.com", ["sparkdsg.com"])).toBe(false);
    expect(isAllowedAdminDomain("admin@notsparkdsg.com", ["sparkdsg.com"])).toBe(false);
  });

  it("refuses a string without a domain", () => {
    expect(isAllowedAdminDomain("sparkdsg.com", ["sparkdsg.com"])).toBe(false);
    expect(isAllowedAdminDomain("admin@", ["sparkdsg.com"])).toBe(false);
  });
});

describe("addAdminUser", () => {
  it("adds a normalised address on an admin domain", async () => {
    const deps = makeDeps();

    const result = await addAdminUser(" Admin@SparkDSG.com ", deps);

    expect(result).toEqual({ ok: true, email: "admin@sparkdsg.com" });
    expect(deps.userExists).toHaveBeenCalledWith("admin@sparkdsg.com");
    expect(deps.insertUser).toHaveBeenCalledTimes(1);
    expect(deps.insertUser).toHaveBeenCalledWith({ email: "admin@sparkdsg.com", now: NOW });
  });

  it("refuses an address outside the admin domains without touching the database", async () => {
    const deps = makeDeps();

    const result = await addAdminUser("admin@gmail.com", deps);

    expect(result).toEqual({ ok: false, fieldError: ADMIN_DOMAIN_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.insertUser).not.toHaveBeenCalled();
  });

  it("refuses a malformed address without touching the database", async () => {
    const deps = makeDeps();

    const result = await addAdminUser("not-an-email", deps);

    expect(result).toEqual({ ok: false, fieldError: INVALID_EMAIL_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.insertUser).not.toHaveBeenCalled();
  });

  it("refuses a duplicate admin without inserting", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true) });

    const result = await addAdminUser("admin@sparkdsg.com", deps);

    expect(result).toEqual({ ok: false, fieldError: ALREADY_ADMIN_MESSAGE });
    expect(deps.userExists).toHaveBeenCalledWith("admin@sparkdsg.com");
    expect(deps.insertUser).not.toHaveBeenCalled();
  });

  it("refuses an address that is already a superuser", async () => {
    const deps = makeDeps({ adminDomains: ["gmail.com"], superuserEmails: ["dev@gmail.com"] });

    const result = await addAdminUser("Dev@Gmail.com", deps);

    expect(result).toEqual({ ok: false, fieldError: ALREADY_ADMIN_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.insertUser).not.toHaveBeenCalled();
  });

  it("reports a duplicate when the unique constraint fires on a concurrent add", async () => {
    const uniqueError = Object.assign(new Error("duplicate key"), {
      cause: Object.assign(new Error("duplicate key"), { code: "23505" }),
    });
    const deps = makeDeps({ insertUser: vi.fn(async () => Promise.reject(uniqueError)) });

    const result = await addAdminUser("admin@sparkdsg.com", deps);

    expect(result).toEqual({ ok: false, fieldError: ALREADY_ADMIN_MESSAGE });
  });

  it("rethrows unexpected insert failures", async () => {
    const deps = makeDeps({
      insertUser: vi.fn(async () => Promise.reject(new Error("connection lost"))),
    });

    await expect(addAdminUser("admin@sparkdsg.com", deps)).rejects.toThrow("connection lost");
  });
});

describe("deleteAdminUser", () => {
  it("deletes another admin by normalised email", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true) });

    const result = await deleteAdminUser(
      { email: " Admin@SparkDSG.com ", actorEmail: "boss@sparkdsg.com" },
      deps,
    );

    expect(result).toEqual({ ok: true, email: "admin@sparkdsg.com" });
    expect(deps.userExists).toHaveBeenCalledWith("admin@sparkdsg.com");
    expect(deps.deleteUserUnlessLast).toHaveBeenCalledTimes(1);
    expect(deps.deleteUserUnlessLast).toHaveBeenCalledWith("admin@sparkdsg.com");
  });

  it("refuses deleting the signed-in admin's own account", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true) });

    const result = await deleteAdminUser(
      { email: "Admin@SparkDSG.com", actorEmail: " admin@sparkdsg.com " },
      deps,
    );

    expect(result).toEqual({ ok: false, error: SELF_DELETE_MESSAGE });
    expect(deps.deleteUserUnlessLast).not.toHaveBeenCalled();
  });

  it("refuses deleting a superuser", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => true) });

    const result = await deleteAdminUser({ email: "Dev@Gmail.com", actorEmail: "admin@sparkdsg.com" }, deps);

    expect(result).toEqual({ ok: false, error: SUPERUSER_DELETE_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.deleteUserUnlessLast).not.toHaveBeenCalled();
  });

  it("refuses deleting an admin that no longer exists", async () => {
    const deps = makeDeps({ userExists: vi.fn(async () => false) });

    const result = await deleteAdminUser(
      { email: "gone@sparkdsg.com", actorEmail: "boss@sparkdsg.com" },
      deps,
    );

    expect(result).toEqual({ ok: false, error: USER_NOT_FOUND_MESSAGE });
    expect(deps.deleteUserUnlessLast).not.toHaveBeenCalled();
  });

  it("refuses deleting the last admin", async () => {
    const deps = makeDeps({
      userExists: vi.fn(async () => true),
      deleteUserUnlessLast: vi.fn(async () => false),
    });

    const result = await deleteAdminUser({ email: "last@sparkdsg.com", actorEmail: "dev@gmail.com" }, deps);

    expect(result).toEqual({ ok: false, error: LAST_ADMIN_DELETE_MESSAGE });
    expect(deps.deleteUserUnlessLast).toHaveBeenCalledWith("last@sparkdsg.com");
  });

  it("refuses a malformed email without touching the database", async () => {
    const deps = makeDeps();

    const result = await deleteAdminUser({ email: "not-an-email", actorEmail: "boss@sparkdsg.com" }, deps);

    expect(result).toEqual({ ok: false, error: INVALID_EMAIL_MESSAGE });
    expect(deps.userExists).not.toHaveBeenCalled();
    expect(deps.deleteUserUnlessLast).not.toHaveBeenCalled();
  });

  it("stops a deleted admin from signing in again", async () => {
    const rows = new Set(["admin@sparkdsg.com", "other@sparkdsg.com"]);
    const userExists = vi.fn(async (email: string) => rows.has(email));
    const deps = makeDeps({
      userExists,
      deleteUserUnlessLast: vi.fn(async (email: string) => {
        if (rows.size <= 1) return false;
        return rows.delete(email);
      }),
    });
    const adminDeps = { superuserEmails: deps.superuserEmails, userExists };

    await expect(isAllowedAdminEmail("admin@sparkdsg.com", adminDeps)).resolves.toBe(true);

    const result = await deleteAdminUser({ email: "admin@sparkdsg.com", actorEmail: "dev@gmail.com" }, deps);

    expect(result).toEqual({ ok: true, email: "admin@sparkdsg.com" });
    await expect(isAllowedAdminEmail("admin@sparkdsg.com", adminDeps)).resolves.toBe(false);
  });
});

describe("listAdminUsers", () => {
  it("marks superusers, merges and de-duplicates users, and sorts by email", async () => {
    const lastLogin = new Date("2026-12-19T09:30:00.000Z");
    const deps = makeDeps({
      superuserEmails: ["dev@gmail.com", "Dev@Gmail.com"],
      listUsers: vi.fn(async () => [
        { email: "zoe@sparkdsg.com", lastLoginAt: lastLogin },
        { email: "admin@sparkdsg.com", lastLoginAt: null },
        { email: "dev@gmail.com", lastLoginAt: NEW_DATE },
      ]),
    });

    const result = await listAdminUsers(deps);

    expect(result).toEqual([
      { email: "admin@sparkdsg.com", role: "admin", lastLoginAt: null },
      { email: "dev@gmail.com", role: "superuser", lastLoginAt: null },
      { email: "zoe@sparkdsg.com", role: "admin", lastLoginAt: lastLogin },
    ]);
  });

  it("returns an empty list when there are no superusers or users", async () => {
    const deps = makeDeps({ superuserEmails: [] });

    await expect(listAdminUsers(deps)).resolves.toEqual([]);
  });
});
