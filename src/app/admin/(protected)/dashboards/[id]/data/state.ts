// State shapes shared by the weekly data server action and its client form. Kept free of server
// imports so the form can import this module safely.
import type { WeeklyData, WeeklyDataFieldErrors } from "@/lib/weekly-data";

export type { WeeklyDataFieldErrors };

export interface WeeklyDataFormValues {
  hoursDevelopment: string;
  hoursStrategyDesign: string;
  hoursTotal: string;
  statusCompleted: string;
  statusInProgress: string;
  statusPlanned: string;
}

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

/** Turns saved weekly data into form field values (null hours stay blank, not 0). */
export function toWeeklyDataFormValues(data: WeeklyData): WeeklyDataFormValues {
  return {
    hoursDevelopment: data.hours.development === null ? "" : String(data.hours.development),
    hoursStrategyDesign: data.hours.strategy_design === null ? "" : String(data.hours.strategy_design),
    hoursTotal: data.hours.total === null ? "" : String(data.hours.total),
    statusCompleted: data.status.completed.join("\n"),
    statusInProgress: data.status.in_progress.join("\n"),
    statusPlanned: data.status.planned.join("\n"),
  };
}
