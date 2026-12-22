// Sign-in codes and magic-link tokens for admins and viewers (docs/spec.md, "Email code flow").
//
// Each request creates one access_codes row holding both a 6-digit code and a 32-byte link token.
// Only keyed hashes are stored, both expire after 24 hours, and using either one marks the row used,
// so the row signs in at most once. Admin rows have dashboard_id NULL; viewer rows name their
// dashboard, so a viewer code can never sign in an admin and vice versa.
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { and, eq, gt, isNull, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { accessCodes } from "@/db/schema";
import { serverEnv } from "@/lib/env";

/** How long a code and its link stay valid (docs/spec.md). */
export const ACCESS_CODE_TTL_HOURS = 24;
export const ACCESS_CODE_TTL_MS = ACCESS_CODE_TTL_HOURS * 60 * 60 * 1000;
export const ACCESS_CODE_LENGTH = 6;
/** Bytes of randomness in a magic-link token, base64url encoded. */
export const ACCESS_TOKEN_BYTES = 32;

/** The part of an access_codes row the app uses after a successful claim. */
export interface AccessCodeRecord {
  id: string;
  email: string;
  dashboardId: string | null;
  expiresAt: Date;
  usedAt: Date | null;
}

/** A row as it is inserted; the store adds the id and used_at. */
export interface AccessCodeInsert {
  email: string;
  dashboardId: string | null;
  codeHash: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface IssuedAccessCode {
  code: string;
  token: string;
  expiresAt: Date;
}

export interface ClaimByCodeInput {
  email: string;
  dashboardId: string | null;
  codeHash: string;
  now: Date;
}

export interface ClaimByTokenInput {
  tokenHash: string;
  dashboardId: string | null;
  now: Date;
}

/**
 * The database operations the module needs. Each claim is one atomic conditional update, so a code
 * or link can be used once even when two requests arrive together.
 */
export interface AccessCodeStore {
  insert(record: AccessCodeInsert): Promise<void>;
  claimByCode(input: ClaimByCodeInput): Promise<AccessCodeRecord | null>;
  claimByToken(input: ClaimByTokenInput): Promise<AccessCodeRecord | null>;
}

/** A 6-digit code, zero-padded (the random source is injectable for tests). */
export function generateAccessCode(random: (min: number, max: number) => number = randomInt): string {
  return String(random(0, 1_000_000)).padStart(ACCESS_CODE_LENGTH, "0");
}

/** A random 32-byte magic-link token as base64url (no padding, URL safe). */
export function generateAccessToken(): string {
  return randomBytes(ACCESS_TOKEN_BYTES).toString("base64url");
}

/**
 * HMAC-SHA256 of a code or token, keyed with SESSION_SECRET. A plain hash would be brute-forced
 * offline for a 6-digit code; the key keeps a leaked database row useless without the secret.
 */
export function hashAccessValue(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function accessCodeSecret(): string {
  return serverEnv().SESSION_SECRET;
}

/**
 * Creates and stores a code and link token for an address. Returns the plaintext pair, which is only
 * ever sent by email; the database keeps the hashes.
 */
export async function createAccessCode(
  input: { email: string; dashboardId: string | null; now?: Date },
  store: AccessCodeStore = accessCodeStore(),
  secret: string = accessCodeSecret(),
): Promise<IssuedAccessCode> {
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + ACCESS_CODE_TTL_MS);
  const code = generateAccessCode();
  const token = generateAccessToken();

  await store.insert({
    email: normalizeAccessCodeEmail(input.email),
    dashboardId: input.dashboardId,
    codeHash: hashAccessValue(code, secret),
    tokenHash: hashAccessValue(token, secret),
    expiresAt,
    createdAt: now,
  });

  return { code, token, expiresAt };
}

/**
 * Claims a row matching the email, scope and code, marking it used. Returns null for an unknown,
 * wrong, expired or already used code, or for a row belonging to another scope.
 */
export async function consumeAccessCode(
  input: { email: string; code: string; dashboardId: string | null; now?: Date },
  store: AccessCodeStore = accessCodeStore(),
  secret: string = accessCodeSecret(),
): Promise<AccessCodeRecord | null> {
  const code = input.code.trim();
  if (!new RegExp(`^\\d{${ACCESS_CODE_LENGTH}}$`).test(code)) return null;
  const now = input.now ?? new Date();

  return store.claimByCode({
    email: normalizeAccessCodeEmail(input.email),
    dashboardId: input.dashboardId,
    codeHash: hashAccessValue(code, secret),
    now,
  });
}

/** Claims a row matching the magic-link token and scope, marking it used. */
export async function consumeAccessToken(
  input: { token: string; dashboardId: string | null; now?: Date },
  store: AccessCodeStore = accessCodeStore(),
  secret: string = accessCodeSecret(),
): Promise<AccessCodeRecord | null> {
  const token = input.token.trim();
  if (!token) return null;
  const now = input.now ?? new Date();

  return store.claimByToken({
    tokenHash: hashAccessValue(token, secret),
    dashboardId: input.dashboardId,
    now,
  });
}

function normalizeAccessCodeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function scopeCondition(dashboardId: string | null): SQL {
  return dashboardId === null ? isNull(accessCodes.dashboardId) : eq(accessCodes.dashboardId, dashboardId);
}

const recordColumns = {
  id: accessCodes.id,
  email: accessCodes.email,
  dashboardId: accessCodes.dashboardId,
  expiresAt: accessCodes.expiresAt,
  usedAt: accessCodes.usedAt,
};

/** The Neon-backed store. Created per call; getDb() keeps the client itself. */
export function accessCodeStore(): AccessCodeStore {
  return {
    async insert(record) {
      await getDb().insert(accessCodes).values(record);
    },
    async claimByCode({ email, dashboardId, codeHash, now }) {
      const rows = await getDb()
        .update(accessCodes)
        .set({ usedAt: now })
        .where(
          and(
            eq(accessCodes.email, email),
            scopeCondition(dashboardId),
            eq(accessCodes.codeHash, codeHash),
            isNull(accessCodes.usedAt),
            gt(accessCodes.expiresAt, now),
          ),
        )
        .returning(recordColumns);
      return rows[0] ?? null;
    },
    async claimByToken({ tokenHash, dashboardId, now }) {
      const rows = await getDb()
        .update(accessCodes)
        .set({ usedAt: now })
        .where(
          and(
            scopeCondition(dashboardId),
            eq(accessCodes.tokenHash, tokenHash),
            isNull(accessCodes.usedAt),
            gt(accessCodes.expiresAt, now),
          ),
        )
        .returning(recordColumns);
      return rows[0] ?? null;
    },
  };
}
