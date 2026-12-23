import { beforeEach, describe, expect, it, vi } from "vitest";
import { RELEASE_NOT_FOUND_MESSAGE } from "@/lib/releases";
import { REPORT_LINK_NOT_FOUND_MESSAGE } from "@/lib/report-links";
import {
  addReleaseAction,
  addReportLinkAction,
  deleteReleaseAction,
  deleteReportLinkAction,
  editReleaseAction,
  editReportLinkAction,
} from "./actions";
import {
  initialAddReleaseState,
  initialAddReportLinkState,
  initialDeleteReleaseState,
  initialDeleteReportLinkState,
  initialEditReleaseState,
  initialEditReportLinkState,
} from "./state";

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  createRelease: vi.fn(),
  updateRelease: vi.fn(),
  deleteRelease: vi.fn(),
  createReportLink: vi.fn(),
  updateReportLink: vi.fn(),
  deleteReportLink: vi.fn(),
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

vi.mock("@/lib/report-links", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/report-links")>();
  return {
    ...actual,
    createReportLink: mocks.createReportLink,
    updateReportLink: mocks.updateReportLink,
    deleteReportLink: mocks.deleteReportLink,
  };
});

const SESSION = { email: "boss@sparkdsg.com", role: "admin" as const, expiresAt: new Date() };
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const RELEASE_ID = "33333333-3333-4333-8333-333333333333";
const LINK_ID = "44444444-4444-4444-8444-444444444444";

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

function reportLinkForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    dashboardId: DASHBOARD_ID,
    title: " Security Report ",
    url: " http://example.com/report ",
    reportDate: "2026-11-30",
    ...overrides,
  });
}

beforeEach(() => {
  mocks.requireAdminSession.mockReset();
  mocks.requireAdminSession.mockResolvedValue(SESSION);
  mocks.createRelease.mockReset();
  mocks.updateRelease.mockReset();
  mocks.deleteRelease.mockReset();
  mocks.createReportLink.mockReset();
  mocks.updateReportLink.mockReset();
  mocks.deleteReportLink.mockReset();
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

describe("addReportLinkAction", () => {
  it("creates from the form values, revalidates lists and public pages and succeeds", async () => {
    mocks.createReportLink.mockResolvedValue({ ok: true, link: {} });

    const result = await addReportLinkAction(initialAddReportLinkState, reportLinkForm());

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.createReportLink).toHaveBeenCalledWith(DASHBOARD_ID, {
      title: " Security Report ",
      url: " http://example.com/report ",
      reportDate: "2026-11-30",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/lists`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organogenesis");
    expect(result).toEqual({ status: "success" });
  });

  it("returns field errors and raw values without revalidating", async () => {
    mocks.createReportLink.mockResolvedValue({
      ok: false,
      fieldErrors: { reportDate: "Report date is required." },
    });

    const result = await addReportLinkAction(
      initialAddReportLinkState,
      reportLinkForm({ title: "", url: "http://example.com", reportDate: "" }),
    );

    expect(result).toEqual({
      status: "error",
      values: { title: "", url: "http://example.com", reportDate: "" },
      fieldErrors: { reportDate: "Report date is required." },
      formError: null,
    });
    expect(mocks.getDashboardById).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns a whole-form error without revalidating", async () => {
    mocks.createReportLink.mockResolvedValue({
      ok: false,
      fieldErrors: {},
      error: "That dashboard no longer exists.",
    });

    const result = await addReportLinkAction(initialAddReportLinkState, reportLinkForm());

    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {},
      formError: "That dashboard no longer exists.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(addReportLinkAction(initialAddReportLinkState, reportLinkForm())).rejects.toThrow(
      "NEXT_REDIRECT:/admin/login",
    );

    expect(mocks.createReportLink).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("editReportLinkAction", () => {
  it("updates, revalidates and returns success with the link id", async () => {
    mocks.updateReportLink.mockResolvedValue({ ok: true, link: {} });

    const result = await editReportLinkAction(
      initialEditReportLinkState,
      reportLinkForm({ linkId: LINK_ID, reportDate: "2026-12-15" }),
    );

    expect(mocks.updateReportLink).toHaveBeenCalledWith(DASHBOARD_ID, {
      linkId: LINK_ID,
      title: " Security Report ",
      url: " http://example.com/report ",
      reportDate: "2026-12-15",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/lists`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organogenesis");
    expect(result).toEqual({ status: "success", linkId: LINK_ID });
  });

  it("returns field errors and the link id without revalidating", async () => {
    mocks.updateReportLink.mockResolvedValue({
      ok: false,
      fieldErrors: { title: "Title is required." },
    });

    const result = await editReportLinkAction(
      initialEditReportLinkState,
      reportLinkForm({ linkId: LINK_ID, title: "" }),
    );

    expect(result).toEqual({
      status: "error",
      linkId: LINK_ID,
      values: {
        title: "",
        url: " http://example.com/report ",
        reportDate: "2026-11-30",
      },
      fieldErrors: { title: "Title is required." },
      formError: null,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      editReportLinkAction(initialEditReportLinkState, reportLinkForm({ linkId: LINK_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.updateReportLink).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteReportLinkAction", () => {
  it("deletes, revalidates and succeeds", async () => {
    mocks.deleteReportLink.mockResolvedValue({ ok: true });

    const result = await deleteReportLinkAction(
      initialDeleteReportLinkState,
      formData({ dashboardId: DASHBOARD_ID, linkId: LINK_ID }),
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.deleteReportLink).toHaveBeenCalledWith(DASHBOARD_ID, LINK_ID);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/lists`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organogenesis");
    expect(result).toEqual({ status: "success" });
  });

  it("returns the error without revalidating", async () => {
    mocks.deleteReportLink.mockResolvedValue({ ok: false, error: REPORT_LINK_NOT_FOUND_MESSAGE });

    const result = await deleteReportLinkAction(
      initialDeleteReportLinkState,
      formData({ dashboardId: DASHBOARD_ID, linkId: LINK_ID }),
    );

    expect(result).toEqual({ status: "error", message: REPORT_LINK_NOT_FOUND_MESSAGE });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      deleteReportLinkAction(
        initialDeleteReportLinkState,
        formData({ dashboardId: DASHBOARD_ID, linkId: LINK_ID }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.deleteReportLink).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
