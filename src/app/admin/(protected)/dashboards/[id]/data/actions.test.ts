import { beforeEach, describe, expect, it, vi } from "vitest";
import { INVALID_HOURS_MESSAGE } from "@/lib/weekly-messages";
import { saveWeeklyDataAction } from "./actions";
import { initialWeeklyDataFormState } from "./state";

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  saveWeeklyData: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/session", () => ({
  requireAdminSession: mocks.requireAdminSession,
}));

vi.mock("@/lib/weekly-data", () => ({
  saveWeeklyData: mocks.saveWeeklyData,
}));

const SESSION = { email: "boss@sparkdsg.com", role: "admin" as const, expiresAt: new Date() };
const DASHBOARD_ID = "11111111-1111-4111-8111-111111111111";
const WEEK = "2026-12-21";

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
}

function weeklyForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    id: DASHBOARD_ID,
    week: WEEK,
    hoursDevelopment: " 12.5 ",
    hoursStrategyDesign: "0",
    hoursTotal: "12.5",
    monthDevelopment: "20",
    monthStrategyDesign: "5.25",
    monthTotal: "25.25",
    quarterDevelopment: "40",
    quarterStrategyDesign: "10",
    quarterTotal: "50",
    retainerPurchased: "40",
    additionalApproved: "5",
    available: "45",
    used: "20",
    remaining: "-5",
    statusCompleted: " Shipped v1 ",
    statusInProgress: "Reviewing PR",
    statusPlanned: "",
    ...overrides,
  });
}

beforeEach(() => {
  mocks.requireAdminSession.mockReset();
  mocks.requireAdminSession.mockResolvedValue(SESSION);
  mocks.saveWeeklyData.mockReset();
  mocks.revalidatePath.mockReset();
});

describe("saveWeeklyDataAction", () => {
  it("saves all sections, revalidates and returns formatted saved values", async () => {
    mocks.saveWeeklyData.mockResolvedValue({
      ok: true,
      data: {
        hours: { development: 0, strategy_design: null, total: 12.5 },
        month: {
          development: 20,
          strategy_design: 5.25,
          total: 25.25,
          retainerPurchased: 40,
          additionalApproved: 5,
          available: 45,
          used: 20,
          remaining: -5,
        },
        quarter: { development: 40, strategy_design: 10, total: 50 },
        status: { completed: ["Shipped v1"], in_progress: [], planned: ["Plan A", "Plan B"] },
      },
    });

    const result = await saveWeeklyDataAction(initialWeeklyDataFormState, weeklyForm());

    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1);
    expect(mocks.saveWeeklyData).toHaveBeenCalledWith(DASHBOARD_ID, WEEK, {
      hoursDevelopment: " 12.5 ",
      hoursStrategyDesign: "0",
      hoursTotal: "12.5",
      monthDevelopment: "20",
      monthStrategyDesign: "5.25",
      monthTotal: "25.25",
      quarterDevelopment: "40",
      quarterStrategyDesign: "10",
      quarterTotal: "50",
      retainerPurchased: "40",
      additionalApproved: "5",
      available: "45",
      used: "20",
      remaining: "-5",
      statusCompleted: " Shipped v1 ",
      statusInProgress: "Reviewing PR",
      statusPlanned: "",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/dashboards/${DASHBOARD_ID}/data`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/d/[slug]", "page");
    expect(result).toEqual({
      status: "saved",
      values: {
        hoursDevelopment: "0",
        hoursStrategyDesign: "",
        hoursTotal: "12.5",
        monthDevelopment: "20",
        monthStrategyDesign: "5.25",
        monthTotal: "25.25",
        quarterDevelopment: "40",
        quarterStrategyDesign: "10",
        quarterTotal: "50",
        retainerPurchased: "40",
        additionalApproved: "5",
        available: "45",
        used: "20",
        remaining: "-5",
        statusCompleted: "Shipped v1",
        statusInProgress: "",
        statusPlanned: "Plan A\nPlan B",
      },
    });
  });

  it("returns field errors and raw values without revalidating", async () => {
    mocks.saveWeeklyData.mockResolvedValue({
      ok: false,
      fieldErrors: { hoursDevelopment: INVALID_HOURS_MESSAGE },
    });

    const result = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      weeklyForm({ hoursDevelopment: "-1", remaining: "-9" }),
    );

    expect(result).toEqual({
      status: "error",
      values: {
        hoursDevelopment: "-1",
        hoursStrategyDesign: "0",
        hoursTotal: "12.5",
        monthDevelopment: "20",
        monthStrategyDesign: "5.25",
        monthTotal: "25.25",
        quarterDevelopment: "40",
        quarterStrategyDesign: "10",
        quarterTotal: "50",
        retainerPurchased: "40",
        additionalApproved: "5",
        available: "45",
        used: "20",
        remaining: "-9",
        statusCompleted: " Shipped v1 ",
        statusInProgress: "Reviewing PR",
        statusPlanned: "",
      },
      fieldErrors: { hoursDevelopment: INVALID_HOURS_MESSAGE },
      formError: null,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns a whole-form error without revalidating", async () => {
    mocks.saveWeeklyData.mockResolvedValue({
      ok: false,
      fieldErrors: {},
      error: "That dashboard no longer exists.",
    });

    const result = await saveWeeklyDataAction(initialWeeklyDataFormState, weeklyForm());

    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {},
      formError: "That dashboard no longer exists.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("treats missing form fields as blank strings", async () => {
    mocks.saveWeeklyData.mockResolvedValue({
      ok: true,
      data: {
        hours: { development: null, strategy_design: null, total: null },
        month: {
          development: null,
          strategy_design: null,
          total: null,
          retainerPurchased: null,
          additionalApproved: null,
          available: null,
          used: null,
          remaining: null,
        },
        quarter: { development: null, strategy_design: null, total: null },
        status: { completed: [], in_progress: [], planned: [] },
      },
    });

    const result = await saveWeeklyDataAction(
      initialWeeklyDataFormState,
      formData({ id: DASHBOARD_ID, week: WEEK }),
    );

    expect(mocks.saveWeeklyData).toHaveBeenCalledWith(DASHBOARD_ID, WEEK, {
      hoursDevelopment: "",
      hoursStrategyDesign: "",
      hoursTotal: "",
      monthDevelopment: "",
      monthStrategyDesign: "",
      monthTotal: "",
      quarterDevelopment: "",
      quarterStrategyDesign: "",
      quarterTotal: "",
      retainerPurchased: "",
      additionalApproved: "",
      available: "",
      used: "",
      remaining: "",
      statusCompleted: "",
      statusInProgress: "",
      statusPlanned: "",
    });
    expect(result).toEqual({
      status: "saved",
      values: {
        hoursDevelopment: "",
        hoursStrategyDesign: "",
        hoursTotal: "",
        monthDevelopment: "",
        monthStrategyDesign: "",
        monthTotal: "",
        quarterDevelopment: "",
        quarterStrategyDesign: "",
        quarterTotal: "",
        retainerPurchased: "",
        additionalApproved: "",
        available: "",
        used: "",
        remaining: "",
        statusCompleted: "",
        statusInProgress: "",
        statusPlanned: "",
      },
    });
  });

  it("does nothing when the admin session was refused", async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error("NEXT_REDIRECT:/admin/login"));

    await expect(saveWeeklyDataAction(initialWeeklyDataFormState, weeklyForm())).rejects.toThrow(
      "NEXT_REDIRECT:/admin/login",
    );

    expect(mocks.saveWeeklyData).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
