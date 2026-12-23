// State shapes shared by the weekly data server action and its client form. Kept free of server
// imports so the form can import this module safely.
import type { WeeklyData, WeeklyDataFieldErrors, WeeklyDataFormInput } from "@/lib/weekly-data";

export type { WeeklyDataFieldErrors };
export type WeeklyDataFormValues = WeeklyDataFormInput;

export type WeeklyDataFormState =
  | { status: "idle" }
  | {
      status: "error";
      values: WeeklyDataFormValues;
      fieldErrors: WeeklyDataFieldErrors;
      formError: string | null;
    }
  | { status: "saved"; values: WeeklyDataFormValues };

export const initialWeeklyDataFormState: WeeklyDataFormState = { status: "idle" };

function toFormNumber(value: number | null): string {
  return value === null ? "" : String(value);
}

/** Turns saved weekly data into form field values (null hours stay blank, not 0). */
export function toWeeklyDataFormValues(data: WeeklyData): WeeklyDataFormValues {
  return {
    hoursDevelopment: toFormNumber(data.hours.development),
    hoursStrategyDesign: toFormNumber(data.hours.strategy_design),
    hoursTotal: toFormNumber(data.hours.total),
    monthDevelopment: toFormNumber(data.month.development),
    monthStrategyDesign: toFormNumber(data.month.strategy_design),
    monthTotal: toFormNumber(data.month.total),
    quarterDevelopment: toFormNumber(data.quarter.development),
    quarterStrategyDesign: toFormNumber(data.quarter.strategy_design),
    quarterTotal: toFormNumber(data.quarter.total),
    retainerPurchased: toFormNumber(data.month.retainerPurchased),
    additionalApproved: toFormNumber(data.month.additionalApproved),
    available: toFormNumber(data.month.available),
    used: toFormNumber(data.month.used),
    remaining: toFormNumber(data.month.remaining),
    statusCompleted: data.status.completed.join("\n"),
    statusInProgress: data.status.in_progress.join("\n"),
    statusPlanned: data.status.planned.join("\n"),
  };
}
