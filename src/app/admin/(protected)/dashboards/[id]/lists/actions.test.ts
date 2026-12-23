import { beforeEach, describe, expect, it, vi } from "vitest";
import { RELEASE_NOT_FOUND_MESSAGE } from "@/lib/releases";
import { addReleaseAction, deleteReleaseAction, editReleaseAction } from "./actions";
import { initialAddReleaseState, initialDeleteReleaseState, initialEditReleaseState } from "./state";

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  createRelease: vi.fn(),
  updateRelease: vi.fn(),
  deleteRelease: vi.fn(),
  getDashboardById: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/session", () => ({
  requireAdminSession: mocks.requireAdminSession,
}));

vi.mock("@/lib/dashboards", () => ({
  getDashboardById: mocks.getDashboardById,
}));

vi.mock("@/lib/releases", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/releases")>();
  return {
    ...actual,
    createRelease: mocks.createRelease,
    updateRelease: mocks.updateRelease,
    deleteRelease: mocks.deleteRelease,
  };
});

const SESSION = { email: "boss@sparkdsg.com", role: "admin" as const, expiresAt: new Date() };
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const RELEASE_ID = "33333333-3333-4333-8333-333333333333";

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
}

function releaseForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    dashboardId: DASHBOARD_ID,
    website: " https://example.com/release ",
    releaseDate: "2026-12-21",
    description: " Short description ",
    ...overrides,
  });
}

beforeEach(() => {
  mocks.requireAdminSession.mockReset();
  mocks.requireAdminSession.mockResolvedValue(SESSION);
  mocks.createRelease.mockReset();
  mocks.updateRelease.mockReset();
  mocks.deleteRelease.mockReset();
  mocks.getDashboardById.mockReset();
  mocks.getDashboardById.mockResolvedValue({ id: DASHBOARD_ID, slug: "organogenesis" });
  mocks.revalidatePath.mockReset();
});

describe("addReleaseAction", () => {
  it("creates from the form values, revalidates lists and public pages and succeeds", async () => {
    mocks.createRelease.mockResolvedValue({ ok: true, release: {} });

    const result = await addReleaseAction(initialAddReleaseState, releaseForm());

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.createRelease).toHaveBeenCalledWith(DASHBOARD_ID, {
      website: " https://example.com/release ",
      releaseDate: "2026-12-21",
      description: " Short description ",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/lists`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organogenesis");
    expect(result).toEqual({ status: "success" });
  });

  it("returns field errors and raw values without revalidating", async () => {
    mocks.createRelease.mockResolvedValue({
      ok: false,
      fieldErrors: { website: "Website is required." },
    });

    const result = await addReleaseAction(
      initialAddReleaseState,
      releaseForm({ website: "", description: "Untouched" }),
    );

    expect(result).toEqual({
      status: "error",
      values: { website: "", releaseDate: "2026-12-21", description: "Untouched" },
      fieldErrors: { website: "Website is required." },
      formError: null,
    });
    expect(mocks.getDashboardById).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns a whole-form error without revalidating", async () => {
    mocks.createRelease.mockResolvedValue({
      ok: false,
      fieldErrors: {},
      error: "That dashboard no longer exists.",
    });

    const result = await addReleaseAction(initialAddReleaseState, releaseForm());

    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {},
      formError: "That dashboard no longer exists.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(addReleaseAction(initialAddReleaseState, releaseForm())).rejects.toThrow(
      "NEXT_REDIRECT:/admin/login",
    );

    expect(mocks.createRelease).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("editReleaseAction", () => {
  it("updates, revalidates and returns success with the release id", async () => {
    mocks.updateRelease.mockResolvedValue({ ok: true, release: {} });

    const result = await editReleaseAction(
      initialEditReleaseState,
      releaseForm({ releaseId: RELEASE_ID, releaseDate: "2026-12-25" }),
    );

    expect(mocks.updateRelease).toHaveBeenCalledWith(DASHBOARD_ID, {
      releaseId: RELEASE_ID,
      website: " https://example.com/release ",
      releaseDate: "2026-12-25",
      description: " Short description ",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/lists`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organogenesis");
    expect(result).toEqual({ status: "success", releaseId: RELEASE_ID });
  });

  it("returns field errors and the release id without revalidating", async () => {
    mocks.updateRelease.mockResolvedValue({
      ok: false,
      fieldErrors: { description: "Description is required." },
    });

    const result = await editReleaseAction(
      initialEditReleaseState,
      releaseForm({ releaseId: RELEASE_ID, description: "" }),
    );

    expect(result).toEqual({
      status: "error",
      releaseId: RELEASE_ID,
      values: { website: " https://example.com/release ", releaseDate: "2026-12-21", description: "" },
      fieldErrors: { description: "Description is required." },
      formError: null,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      editReleaseAction(initialEditReleaseState, releaseForm({ releaseId: RELEASE_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.updateRelease).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteReleaseAction", () => {
  it("deletes, revalidates and succeeds", async () => {
    mocks.deleteRelease.mockResolvedValue({ ok: true });

    const result = await deleteReleaseAction(
      initialDeleteReleaseState,
      formData({ dashboardId: DASHBOARD_ID, releaseId: RELEASE_ID }),
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.deleteRelease).toHaveBeenCalledWith(DASHBOARD_ID, RELEASE_ID);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/lists`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organogenesis");
    expect(result).toEqual({ status: "success" });
  });

  it("returns the error without revalidating", async () => {
    mocks.deleteRelease.mockResolvedValue({ ok: false, error: RELEASE_NOT_FOUND_MESSAGE });

    const result = await deleteReleaseAction(
      initialDeleteReleaseState,
      formData({ dashboardId: DASHBOARD_ID, releaseId: RELEASE_ID }),
    );

    expect(result).toEqual({ status: "error", message: RELEASE_NOT_FOUND_MESSAGE });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      deleteReleaseAction(
        initialDeleteReleaseState,
        formData({ dashboardId: DASHBOARD_ID, releaseId: RELEASE_ID }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.deleteRelease).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
