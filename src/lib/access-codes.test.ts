import { describe, expect, it, vi } from "vitest";
import {
  ACCESS_CODE_TTL_MS,
  ACCESS_TOKEN_BYTES,
  type AccessCodeInsert,
  type AccessCodeRecord,
  type AccessCodeStore,
  consumeAccessCode,
  consumeAccessToken,
  createAccessCode,
  generateAccessCode,
  generateAccessToken,
  hashAccessValue,
} from "./access-codes";

const mocks = vi.hoisted(() => ({
  secret: "test-secret-test-secret-test-secret",
}));

vi.mock("@/lib/env", () => ({
  serverEnv: () => ({ SESSION_SECRET: mocks.secret }),
}));

interface MemoryRow extends AccessCodeInsert {
  id: string;
  usedAt: Date | null;
}

/**
 * In-memory AccessCodeStore with the same single-statement semantics as the Neon store: a row is
 * claimed only when it matches the scope and hash, is unused and has not expired, and claiming
 * marks it used.
 */
function memoryStore(): AccessCodeStore & { rows: MemoryRow[] } {
  const rows: MemoryRow[] = [];
  let nextId = 1;

  function claim(row: MemoryRow | undefined, now: Date): AccessCodeRecord | null {
    if (!row) return null;
    row.usedAt = now;
    return {
      id: row.id,
      email: row.email,
      dashboardId: row.dashboardId,
      expiresAt: row.expiresAt,
      usedAt: row.usedAt,
    };
  }

  return {
    rows,
    async insert(record) {
      rows.push({ ...record, id: `row-${nextId++}`, usedAt: null });
    },
    async claimByCode({ email, dashboardId, codeHash, now }) {
      const row = rows.find(
        (item) =>
          item.email === email &&
          item.dashboardId === dashboardId &&
          item.codeHash === codeHash &&
          item.usedAt === null &&
          item.expiresAt.getTime() > now.getTime(),
      );
      return claim(row, now);
    },
    async claimByToken({ tokenHash, dashboardId, now }) {
      const row = rows.find(
        (item) =>
          item.dashboardId === dashboardId &&
          item.tokenHash === tokenHash &&
          item.usedAt === null &&
          item.expiresAt.getTime() > now.getTime(),
      );
      return claim(row, now);
    },
  };
}

const NOW = new Date("2026-12-20T10:00:00.000Z");
const LATER = new Date(NOW.getTime() + 60_000);
const EXPIRED = new Date(NOW.getTime() + ACCESS_CODE_TTL_MS + 1);

describe("generating codes and tokens", () => {
  it("generates a zero-padded 6-digit code", () => {
    expect(generateAccessCode(() => 42)).toBe("000042");
    expect(generateAccessCode(() => 999_999)).toBe("999999");
    for (let index = 0; index < 100; index += 1) {
      expect(generateAccessCode()).toMatch(/^\d{6}$/);
    }
  });

  it("generates a random 32-byte base64url token", () => {
    const first = generateAccessToken();
    const second = generateAccessToken();

    expect(ACCESS_TOKEN_BYTES).toBe(32);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });
});

describe("hashAccessValue", () => {
  it("is a deterministic keyed hash, not the plaintext", () => {
    const hash = hashAccessValue("123456", mocks.secret);

    expect(hash).toBe(hashAccessValue("123456", mocks.secret));
    expect(hash).not.toBe("123456");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("depends on the secret, so a leaked row cannot be checked offline without it", () => {
    expect(hashAccessValue("123456", mocks.secret)).not.toBe(
      hashAccessValue("123456", "another-secret-another-secret-1234"),
    );
  });
});

describe("createAccessCode", () => {
  it("stores only hashes, scoped and expiring after 24 hours", async () => {
    const store = memoryStore();

    const issued = await createAccessCode(
      { email: " Admin@Example.com ", dashboardId: null, now: NOW },
      store,
    );

    expect(issued.code).toMatch(/^\d{6}$/);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.expiresAt).toEqual(new Date(NOW.getTime() + 24 * 60 * 60 * 1000));
    expect(store.rows).toHaveLength(1);

    const row = store.rows[0];
    expect(row).toBeDefined();
    expect(row?.email).toBe("admin@example.com");
    expect(row?.dashboardId).toBeNull();
    expect(row?.expiresAt).toEqual(issued.expiresAt);
    expect(row?.createdAt).toEqual(NOW);
    expect(row?.codeHash).toBe(hashAccessValue(issued.code, mocks.secret));
    expect(row?.tokenHash).toBe(hashAccessValue(issued.token, mocks.secret));
    expect(row?.codeHash).not.toBe(issued.code);
    expect(row?.tokenHash).not.toBe(issued.token);
    expect(JSON.stringify(row)).not.toContain(issued.code);
    expect(JSON.stringify(row)).not.toContain(issued.token);
  });
});

describe("consumeAccessCode", () => {
  it("accepts the code once and refuses reuse", async () => {
    const store = memoryStore();
    const { code } = await createAccessCode(
      { email: "admin@example.com", dashboardId: null, now: NOW },
      store,
    );

    const first = await consumeAccessCode(
      { email: " ADMIN@example.com ", code, dashboardId: null, now: LATER },
      store,
    );
    const second = await consumeAccessCode(
      { email: "admin@example.com", code, dashboardId: null, now: LATER },
      store,
    );

    expect(first).toMatchObject({ email: "admin@example.com", dashboardId: null, usedAt: LATER });
    expect(second).toBeNull();
    expect(store.rows[0]?.usedAt).toEqual(LATER);
  });

  it("refuses a wrong code or a different email", async () => {
    const store = memoryStore();
    const { code } = await createAccessCode(
      { email: "admin@example.com", dashboardId: null, now: NOW },
      store,
    );
    const wrongCode = code === "000000" ? "000001" : "000000";

    expect(
      await consumeAccessCode(
        { email: "admin@example.com", code: wrongCode, dashboardId: null, now: LATER },
        store,
      ),
    ).toBeNull();
    expect(
      await consumeAccessCode({ email: "other@example.com", code, dashboardId: null, now: LATER }, store),
    ).toBeNull();
    expect(
      await consumeAccessCode({ email: "admin@example.com", code, dashboardId: null, now: LATER }, store),
    ).not.toBeNull();
  });

  it("refuses a code at or after its 24-hour expiry", async () => {
    const store = memoryStore();
    const { code } = await createAccessCode(
      { email: "admin@example.com", dashboardId: null, now: NOW },
      store,
    );

    expect(
      await consumeAccessCode({ email: "admin@example.com", code, dashboardId: null, now: EXPIRED }, store),
    ).toBeNull();
    expect(store.rows[0]?.usedAt).toBeNull();
  });

  it("refuses a malformed code without querying the store", async () => {
    const store = memoryStore();
    const claimSpy = vi.spyOn(store, "claimByCode");

    expect(
      await consumeAccessCode(
        { email: "admin@example.com", code: "12ab", dashboardId: null, now: NOW },
        store,
      ),
    ).toBeNull();
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it("does not let a viewer row sign in as admin or an admin row as a viewer", async () => {
    const store = memoryStore();
    const viewer = await createAccessCode(
      { email: "viewer@example.com", dashboardId: "dash-1", now: NOW },
      store,
    );
    const admin = await createAccessCode({ email: "admin@example.com", dashboardId: null, now: NOW }, store);

    expect(
      await consumeAccessCode(
        { email: "viewer@example.com", code: viewer.code, dashboardId: null, now: LATER },
        store,
      ),
    ).toBeNull();
    expect(
      await consumeAccessCode(
        { email: "admin@example.com", code: admin.code, dashboardId: "dash-1", now: LATER },
        store,
      ),
    ).toBeNull();
    expect(
      await consumeAccessCode(
        { email: "admin@example.com", code: admin.code, dashboardId: null, now: LATER },
        store,
      ),
    ).not.toBeNull();
    expect(
      await consumeAccessCode(
        { email: "viewer@example.com", code: viewer.code, dashboardId: "dash-1", now: LATER },
        store,
      ),
    ).not.toBeNull();
  });
});

describe("consumeAccessToken", () => {
  it("accepts the token once and refuses reuse", async () => {
    const store = memoryStore();
    const { token } = await createAccessCode(
      { email: "admin@example.com", dashboardId: null, now: NOW },
      store,
    );

    const first = await consumeAccessToken({ token: ` ${token} `, dashboardId: null, now: LATER }, store);
    const second = await consumeAccessToken({ token, dashboardId: null, now: LATER }, store);

    expect(first).toMatchObject({ email: "admin@example.com", dashboardId: null, usedAt: LATER });
    expect(second).toBeNull();
  });

  it("refuses an unknown token, an empty token and an expired token", async () => {
    const store = memoryStore();
    const { token } = await createAccessCode(
      { email: "admin@example.com", dashboardId: null, now: NOW },
      store,
    );

    expect(
      await consumeAccessToken({ token: "unknown-token", dashboardId: null, now: LATER }, store),
    ).toBeNull();
    expect(await consumeAccessToken({ token: "", dashboardId: null, now: LATER }, store)).toBeNull();
    expect(await consumeAccessToken({ token, dashboardId: null, now: EXPIRED }, store)).toBeNull();
    expect(store.rows[0]?.usedAt).toBeNull();
  });

  it("makes the emailed code unusable once the link from the same email is used", async () => {
    const store = memoryStore();
    const { code, token } = await createAccessCode(
      { email: "admin@example.com", dashboardId: null, now: NOW },
      store,
    );

    expect(await consumeAccessToken({ token, dashboardId: null, now: LATER }, store)).not.toBeNull();
    expect(
      await consumeAccessCode({ email: "admin@example.com", code, dashboardId: null, now: LATER }, store),
    ).toBeNull();
  });

  it("does not let a viewer token sign in as admin", async () => {
    const store = memoryStore();
    const viewer = await createAccessCode(
      { email: "admin@example.com", dashboardId: "dash-1", now: NOW },
      store,
    );

    expect(
      await consumeAccessToken({ token: viewer.token, dashboardId: null, now: LATER }, store),
    ).toBeNull();
    expect(
      await consumeAccessToken({ token: viewer.token, dashboardId: "dash-1", now: LATER }, store),
    ).not.toBeNull();
  });
});
