// Admin user management rules (docs/spec.md, "Roles and access" and "Admin area > Users"): listing
// admins and superusers, adding an admin by email on an allowed domain, and deleting an admin. The
// dependencies are injectable so the rules can be unit-tested without Neon.
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { adminEmailSchema, normalizeAdminEmail } from "@/lib/admin-auth";
import {
  ADMIN_DOMAIN_MESSAGE,
  ALREADY_ADMIN_MESSAGE,
  INVALID_EMAIL_MESSAGE,
  LAST_ADMIN_DELETE_MESSAGE,
  SELF_DELETE_MESSAGE,
  SUPERUSER_DELETE_MESSAGE,
  USER_NOT_FOUND_MESSAGE,
} from "@/lib/auth-messages";
import { serverEnv } from "@/lib/env";

export const addAdminUserSchema = z.object({ email: adminEmailSchema });
export const deleteAdminUserSchema = z.object({ email: adminEmailSchema });

export interface AdminUserRecord {
  email: string;
  lastLoginAt: Date | null;
}

export type AdminUserRole = "admin" | "superuser";

/** One row of the /admin/users list. Superusers come from SUPERUSER_EMAILS and have no actions. */
export interface AdminUserListItem {
  email: string;
  role: AdminUserRole;
  lastLoginAt: Date | null;
}

export interface AdminUsersDeps {
  /** Lower-cased ADMIN_EMAIL_DOMAINS. */
  adminDomains: string[];
  /** Lower-cased SUPERUSER_EMAILS. */
  superuserEmails: string[];
  now(): Date;
  listUsers(): Promise<AdminUserRecord[]>;
  /** Whether the users table has a row for this (already normalised) email. */
  userExists(email: string): Promise<boolean>;
  /** Inserts a normalised email into the users table. */
  insertUser(input: { email: string; now: Date }): Promise<void>;
  /**
   * Deletes the users row for a normalised email only when the users table has more than one row.
   * Resolves true when a row was deleted and false when it was the last row.
   * Concurrent deletes must not be able to empty the table.
   */
  deleteUserUnlessLast(email: string): Promise<boolean>;
}

/** The real dependencies: Neon and the wall clock, read at call time. */
export function defaultAdminUsersDeps(): AdminUsersDeps {
  const env = serverEnv();

  return {
    adminDomains: env.ADMIN_EMAIL_DOMAINS,
    superuserEmails: env.SUPERUSER_EMAILS,
    now: () => new Date(),
    async listUsers() {
      return getDb().select({ email: users.email, lastLoginAt: users.lastLoginAt }).from(users);
    },
    async userExists(email) {
      const rows = await getDb().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      return rows.length > 0;
    },
    async insertUser({ email, now }) {
      await getDb().insert(users).values({ email, createdAt: now });
    },
    async deleteUserUnlessLast(email) {
      // Lock every users row in id order inside this DELETE so two concurrent deletes cannot
      // both observe count > 1 and empty the table. neon-http has no interactive transactions.
      const deleted = await getDb()
        .delete(users)
        .where(
          and(
            eq(users.email, email),
            sql`(select count(*) from (select ${users.id} from ${users} order by ${users.id} for update) as locked_users) > 1`,
          ),
        )
        .returning({ id: users.id });
      return deleted.length > 0;
    },
  };
}

function normalizeList(values: string[]): string[] {
  return values.map((value) => value.trim().toLowerCase()).filter(Boolean);
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && typeof current === "object" && current !== null; depth += 1) {
    if ((current as { code?: unknown }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Whether an email's domain is an exact match on the admin domain list (ADMIN_EMAIL_DOMAINS). */
export function isAllowedAdminDomain(email: string, adminDomains: string[]): boolean {
  const normalized = normalizeAdminEmail(email);
  const at = normalized.lastIndexOf("@");
  if (at <= 0 || at === normalized.length - 1) return false;
  const domain = normalized.slice(at + 1);
  return normalizeList(adminDomains).includes(domain);
}

/**
 * Lists superusers from SUPERUSER_EMAILS and rows from the users table, normalised and de-duplicated
 * by email. A superuser entry wins over a matching users row, and the list is sorted by email.
 */
export async function listAdminUsers(
  deps: AdminUsersDeps = defaultAdminUsersDeps(),
): Promise<AdminUserListItem[]> {
  const items = new Map<string, AdminUserListItem>();

  for (const email of normalizeList(deps.superuserEmails)) {
    items.set(email, { email, role: "superuser", lastLoginAt: null });
  }

  for (const record of await deps.listUsers()) {
    const email = normalizeAdminEmail(record.email);
    if (!email || items.has(email)) continue;
    items.set(email, { email, role: "admin", lastLoginAt: record.lastLoginAt });
  }

  return [...items.values()].sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0));
}

export type AddAdminUserResult = { ok: true; email: string } | { ok: false; fieldError: string };

/**
 * Adds an admin by email: the address must be valid, on ADMIN_EMAIL_DOMAINS and not already an admin
 * or superuser. The email is stored trimmed and lower-cased.
 */
export async function addAdminUser(
  rawEmail: string,
  deps: AdminUsersDeps = defaultAdminUsersDeps(),
): Promise<AddAdminUserResult> {
  const parsed = addAdminUserSchema.safeParse({ email: rawEmail });
  if (!parsed.success) return { ok: false, fieldError: INVALID_EMAIL_MESSAGE };

  const email = parsed.data.email;
  if (!isAllowedAdminDomain(email, deps.adminDomains)) {
    return { ok: false, fieldError: ADMIN_DOMAIN_MESSAGE };
  }
  if (normalizeList(deps.superuserEmails).includes(email)) {
    return { ok: false, fieldError: ALREADY_ADMIN_MESSAGE };
  }
  if (await deps.userExists(email)) {
    return { ok: false, fieldError: ALREADY_ADMIN_MESSAGE };
  }

  try {
    await deps.insertUser({ email, now: deps.now() });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, fieldError: ALREADY_ADMIN_MESSAGE };
    throw error;
  }

  return { ok: true, email };
}

export type DeleteAdminUserResult = { ok: true; email: string } | { ok: false; error: string };

/**
 * Deletes a users-table admin. Refuses superuser addresses, the signed-in admin's own address, and
 * the last row in the users table; the last-admin guard runs inside the conditional DELETE, which
 * locks the users rows so concurrent deletes cannot empty the table.
 */
export async function deleteAdminUser(
  input: { email: string; actorEmail: string },
  deps: AdminUsersDeps = defaultAdminUsersDeps(),
): Promise<DeleteAdminUserResult> {
  const parsed = deleteAdminUserSchema.safeParse({ email: input.email });
  if (!parsed.success) return { ok: false, error: INVALID_EMAIL_MESSAGE };

  const email = parsed.data.email;
  const actorEmail = normalizeAdminEmail(input.actorEmail);

  if (normalizeList(deps.superuserEmails).includes(email)) {
    return { ok: false, error: SUPERUSER_DELETE_MESSAGE };
  }
  if (email === actorEmail) {
    return { ok: false, error: SELF_DELETE_MESSAGE };
  }
  if (!(await deps.userExists(email))) {
    return { ok: false, error: USER_NOT_FOUND_MESSAGE };
  }
  if (!(await deps.deleteUserUnlessLast(email))) {
    return { ok: false, error: LAST_ADMIN_DELETE_MESSAGE };
  }

  return { ok: true, email };
}
