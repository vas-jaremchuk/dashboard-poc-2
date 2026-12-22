import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_DOMAIN_MESSAGE, INVALID_EMAIL_MESSAGE, SELF_DELETE_MESSAGE } from "@/lib/auth-messages";
import { addAdminUserAction, deleteAdminUserAction } from "./actions";
import { initialAddAdminUserState, initialDeleteAdminUserState } from "./state";

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  addAdminUser: vi.fn(),
  deleteAdminUser: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/session", () => ({
  requireAdminSession: mocks.requireAdminSession,
}));

vi.mock("@/lib/admin-users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin-users")>();
  return {
    ...actual,
    addAdminUser: mocks.addAdminUser,
    deleteAdminUser: mocks.deleteAdminUser,
  };
});

const SESSION = { email: "boss@sparkdsg.com", role: "admin" as const, expiresAt: new Date() };

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
}

beforeEach(() => {
  mocks.requireAdminSession.mockReset();
  mocks.requireAdminSession.mockResolvedValue(SESSION);
  mocks.addAdminUser.mockReset();
  mocks.deleteAdminUser.mockReset();
  mocks.revalidatePath.mockReset();
});

describe("addAdminUserAction", () => {
  it("adds a normalised email, revalidates and reports success", async () => {
    mocks.addAdminUser.mockResolvedValue({ ok: true, email: "new@sparkdsg.com" });

    const result = await addAdminUserAction(
      initialAddAdminUserState,
      formData({ email: " New@SparkDSG.com " }),
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.addAdminUser).toHaveBeenCalledWith("new@sparkdsg.com");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/users");
    expect(result).toEqual({ status: "success", email: "new@sparkdsg.com" });
  });

  it("shows a field error for a malformed email without saving", async () => {
    const result = await addAdminUserAction(initialAddAdminUserState, formData({ email: "not-an-email" }));

    expect(result).toEqual({ status: "error", email: "not-an-email", fieldError: INVALID_EMAIL_MESSAGE });
    expect(mocks.addAdminUser).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("passes a domain refusal back next to the email field without revalidating", async () => {
    mocks.addAdminUser.mockResolvedValue({ ok: false, fieldError: ADMIN_DOMAIN_MESSAGE });

    const result = await addAdminUserAction(
      initialAddAdminUserState,
      formData({ email: "someone@gmail.com" }),
    );

    expect(result).toEqual({
      status: "error",
      email: "someone@gmail.com",
      fieldError: ADMIN_DOMAIN_MESSAGE,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      addAdminUserAction(initialAddAdminUserState, formData({ email: "new@sparkdsg.com" })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.addAdminUser).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteAdminUserAction", () => {
  it("deletes another admin as the signed-in actor and revalidates", async () => {
    mocks.deleteAdminUser.mockResolvedValue({ ok: true, email: "gone@sparkdsg.com" });

    const result = await deleteAdminUserAction(
      initialDeleteAdminUserState,
      formData({ email: " Gone@SparkDSG.com " }),
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.deleteAdminUser).toHaveBeenCalledWith({
      email: "gone@sparkdsg.com",
      actorEmail: "boss@sparkdsg.com",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/users");
    expect(result).toEqual({ status: "success" });
  });

  it("shows an error for a malformed email without deleting", async () => {
    const result = await deleteAdminUserAction(initialDeleteAdminUserState, formData({ email: "bad" }));

    expect(result).toEqual({ status: "error", message: INVALID_EMAIL_MESSAGE });
    expect(mocks.deleteAdminUser).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("reports a server refusal such as self-delete without revalidating", async () => {
    mocks.deleteAdminUser.mockResolvedValue({ ok: false, error: SELF_DELETE_MESSAGE });

    const result = await deleteAdminUserAction(
      initialDeleteAdminUserState,
      formData({ email: "boss@sparkdsg.com" }),
    );

    expect(result).toEqual({ status: "error", message: SELF_DELETE_MESSAGE });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      deleteAdminUserAction(initialDeleteAdminUserState, formData({ email: "gone@sparkdsg.com" })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.deleteAdminUser).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
