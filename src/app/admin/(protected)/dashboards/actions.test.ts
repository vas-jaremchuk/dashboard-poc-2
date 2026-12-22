import { beforeEach, describe, expect, it, vi } from "vitest";
import { INVALID_DASHBOARD_SETTINGS_MESSAGE, SLUG_TAKEN_MESSAGE } from "@/lib/dashboard-messages";
import {
  createDashboardAction,
  deleteDashboardAction,
  updateDashboardDetailsAction,
  updateDashboardSettingsAction,
} from "./actions";
import {
  initialCreateDashboardState,
  initialDashboardDetailsState,
  initialDashboardSettingsState,
  initialDeleteDashboardState,
} from "./state";

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  createDashboard: vi.fn(),
  updateDashboardDetails: vi.fn(),
  updateDashboardSettings: vi.fn(),
  deleteDashboard: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("@/lib/session", () => ({
  requireAdminSession: mocks.requireAdminSession,
}));

vi.mock("@/lib/dashboards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboards")>();
  return {
    ...actual,
    createDashboard: mocks.createDashboard,
    updateDashboardDetails: mocks.updateDashboardDetails,
    updateDashboardSettings: mocks.updateDashboardSettings,
    deleteDashboard: mocks.deleteDashboard,
  };
});

const SESSION = { email: "boss@sparkdsg.com", role: "admin" as const, expiresAt: new Date() };
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";

function formData(entries: Record<string, string>, lists: Record<string, string[]> = {}): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  for (const [name, values] of Object.entries(lists)) {
    for (const value of values) data.append(name, value);
  }
  return data;
}

function detailsForm(overrides: Record<string, string> = {}) {
  return formData({
    name: " Organogenesis ",
    clientName: " Organogenesis Inc. ",
    slug: " Organo-Genesis ",
    domains: " Reports.Organogenesis.com\norganogenesis-reports.vercel.app ",
    allowedDomains: " @Organogenesis.com\nsparkdsg.com ",
    logoUrl: " https://example.com/logo.png ",
    ...overrides,
  });
}

beforeEach(() => {
  mocks.requireAdminSession.mockReset();
  mocks.requireAdminSession.mockResolvedValue(SESSION);
  mocks.createDashboard.mockReset();
  mocks.updateDashboardDetails.mockReset();
  mocks.updateDashboardSettings.mockReset();
  mocks.deleteDashboard.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.redirect.mockReset();
  mocks.redirect.mockImplementation(() => {
    throw new Error("NEXT_REDIRECT");
  });
});

describe("createDashboardAction", () => {
  it("creates from the form values, revalidates and redirects to the settings page", async () => {
    mocks.createDashboard.mockResolvedValue({
      ok: true,
      id: DASHBOARD_ID,
      slug: "organo-genesis",
      details: {
        name: "Organogenesis",
        clientName: "Organogenesis Inc.",
        slug: "organo-genesis",
        domains: ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
        allowedDomains: ["organogenesis.com", "sparkdsg.com"],
        logoUrl: "https://example.com/logo.png",
      },
    });

    await expect(createDashboardAction(initialCreateDashboardState, detailsForm())).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.createDashboard).toHaveBeenCalledWith({
      name: " Organogenesis ",
      clientName: " Organogenesis Inc. ",
      slug: " Organo-Genesis ",
      domains: " Reports.Organogenesis.com\norganogenesis-reports.vercel.app ",
      allowedDomains: " @Organogenesis.com\nsparkdsg.com ",
      logoUrl: " https://example.com/logo.png ",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/dashboards");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organo-genesis");
    expect(mocks.redirect).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}`);
  });

  it("returns field errors and form values without revalidating or redirecting", async () => {
    mocks.createDashboard.mockResolvedValue({
      ok: false,
      fieldErrors: { slug: SLUG_TAKEN_MESSAGE },
    });

    const result = await createDashboardAction(initialCreateDashboardState, detailsForm({ slug: "taken" }));

    expect(result).toEqual({
      status: "error",
      values: {
        name: " Organogenesis ",
        clientName: " Organogenesis Inc. ",
        slug: "taken",
        domains: " Reports.Organogenesis.com\norganogenesis-reports.vercel.app ",
        allowedDomains: " @Organogenesis.com\nsparkdsg.com ",
        logoUrl: " https://example.com/logo.png ",
      },
      fieldErrors: { slug: SLUG_TAKEN_MESSAGE },
      formError: null,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(createDashboardAction(initialCreateDashboardState, detailsForm())).rejects.toThrow(
      "NEXT_REDIRECT:/admin/login",
    );

    expect(mocks.createDashboard).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("updateDashboardDetailsAction", () => {
  it("updates details, revalidates and returns normalised saved values", async () => {
    mocks.updateDashboardDetails.mockResolvedValue({
      ok: true,
      id: DASHBOARD_ID,
      slug: "organo-genesis",
      details: {
        name: "Organogenesis",
        clientName: "Organogenesis Inc.",
        slug: "organo-genesis",
        domains: ["reports.organogenesis.com", "organogenesis-reports.vercel.app"],
        allowedDomains: ["organogenesis.com", "sparkdsg.com"],
        logoUrl: "https://example.com/logo.png",
      },
    });

    const result = await updateDashboardDetailsAction(
      initialDashboardDetailsState,
      detailsForm({ id: DASHBOARD_ID }),
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.updateDashboardDetails).toHaveBeenCalledWith(DASHBOARD_ID, {
      name: " Organogenesis ",
      clientName: " Organogenesis Inc. ",
      slug: " Organo-Genesis ",
      domains: " Reports.Organogenesis.com\norganogenesis-reports.vercel.app ",
      allowedDomains: " @Organogenesis.com\nsparkdsg.com ",
      logoUrl: " https://example.com/logo.png ",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/organo-genesis");
    expect(result).toEqual({
      status: "saved",
      values: {
        name: "Organogenesis",
        clientName: "Organogenesis Inc.",
        slug: "organo-genesis",
        domains: "reports.organogenesis.com\norganogenesis-reports.vercel.app",
        allowedDomains: "organogenesis.com\nsparkdsg.com",
        logoUrl: "https://example.com/logo.png",
      },
    });
  });

  it("reports a duplicate slug next to the field without revalidating", async () => {
    mocks.updateDashboardDetails.mockResolvedValue({
      ok: false,
      fieldErrors: { slug: SLUG_TAKEN_MESSAGE },
    });

    const result = await updateDashboardDetailsAction(
      initialDashboardDetailsState,
      detailsForm({ id: DASHBOARD_ID, slug: "taken" }),
    );

    expect(result).toMatchObject({
      status: "error",
      fieldErrors: { slug: SLUG_TAKEN_MESSAGE },
      formError: null,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns the not-found error without revalidating", async () => {
    mocks.updateDashboardDetails.mockResolvedValue({
      ok: false,
      fieldErrors: {},
      error: "That dashboard no longer exists.",
    });

    const result = await updateDashboardDetailsAction(
      initialDashboardDetailsState,
      detailsForm({ id: DASHBOARD_ID }),
    );

    expect(result).toMatchObject({ status: "error", formError: "That dashboard no longer exists." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      updateDashboardDetailsAction(initialDashboardDetailsState, detailsForm({ id: DASHBOARD_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.updateDashboardDetails).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("updateDashboardSettingsAction", () => {
  it("passes the raw widgets for validation and returns canonical saved values", async () => {
    mocks.updateDashboardSettings.mockResolvedValue({ ok: true });

    const result = await updateDashboardSettingsAction(
      initialDashboardSettingsState,
      formData({ id: DASHBOARD_ID, published: "on" }, { widgets: ["reports", "hours", "reports"] }),
    );

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.updateDashboardSettings).toHaveBeenCalledWith(DASHBOARD_ID, {
      published: true,
      enabledWidgets: ["reports", "hours", "reports"],
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/dashboards");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(result).toEqual({
      status: "saved",
      values: { published: true, enabledWidgets: ["hours", "reports"] },
    });
  });

  it("treats a missing published checkbox as unpublished and no widgets as none", async () => {
    mocks.updateDashboardSettings.mockResolvedValue({ ok: true });

    const result = await updateDashboardSettingsAction(
      initialDashboardSettingsState,
      formData({ id: DASHBOARD_ID }),
    );

    expect(mocks.updateDashboardSettings).toHaveBeenCalledWith(DASHBOARD_ID, {
      published: false,
      enabledWidgets: [],
    });
    expect(result).toEqual({
      status: "saved",
      values: { published: false, enabledWidgets: [] },
    });
  });

  it("shows the refusal message without revalidating", async () => {
    mocks.updateDashboardSettings.mockResolvedValue({
      ok: false,
      error: INVALID_DASHBOARD_SETTINGS_MESSAGE,
    });

    const result = await updateDashboardSettingsAction(
      initialDashboardSettingsState,
      formData({ id: DASHBOARD_ID, published: "on" }, { widgets: ["bogus"] }),
    );

    expect(result).toEqual({
      status: "error",
      values: { published: true, enabledWidgets: [] },
      message: INVALID_DASHBOARD_SETTINGS_MESSAGE,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      updateDashboardSettingsAction(initialDashboardSettingsState, formData({ id: DASHBOARD_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.updateDashboardSettings).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteDashboardAction", () => {
  it("deletes, revalidates and redirects to the list", async () => {
    mocks.deleteDashboard.mockResolvedValue({ ok: true });

    await expect(
      deleteDashboardAction(initialDeleteDashboardState, formData({ id: DASHBOARD_ID })),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.deleteDashboard).toHaveBeenCalledWith(DASHBOARD_ID);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/dashboards");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin/dashboards");
  });

  it("returns the error without revalidating or redirecting", async () => {
    mocks.deleteDashboard.mockResolvedValue({ ok: false, error: "That dashboard no longer exists." });

    const result = await deleteDashboardAction(initialDeleteDashboardState, formData({ id: DASHBOARD_ID }));

    expect(result).toEqual({ status: "error", message: "That dashboard no longer exists." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(
      deleteDashboardAction(initialDeleteDashboardState, formData({ id: DASHBOARD_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

    expect(mocks.deleteDashboard).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
