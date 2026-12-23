"use server";

// Server action for /admin/dashboards/[id]/data. Checks the admin session again (not just the
// protected layout), validates FormData inside saveWeeklyData, and returns state instead of
// redirecting so the chosen week stays in the URL.
import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/session";
import { saveWeeklyData } from "@/lib/weekly-data";
import { toWeeklyDataFormValues, type WeeklyDataFormState, type WeeklyDataFormValues } from "./state";

function formValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Saves the Hours (week, month, quarter, retainer) and Status Updates sections together. */
export async function saveWeeklyDataAction(
  _previous: WeeklyDataFormState,
  formData: FormData,
): Promise<WeeklyDataFormState> {
  await requireAdminSession();

  const id = formValue(formData, "id");
  const week = formValue(formData, "week");
  const values: WeeklyDataFormValues = {
    hoursDevelopment: formValue(formData, "hoursDevelopment"),
    hoursStrategyDesign: formValue(formData, "hoursStrategyDesign"),
    hoursTotal: formValue(formData, "hoursTotal"),
    monthDevelopment: formValue(formData, "monthDevelopment"),
    monthStrategyDesign: formValue(formData, "monthStrategyDesign"),
    monthTotal: formValue(formData, "monthTotal"),
    quarterDevelopment: formValue(formData, "quarterDevelopment"),
    quarterStrategyDesign: formValue(formData, "quarterStrategyDesign"),
    quarterTotal: formValue(formData, "quarterTotal"),
    retainerPurchased: formValue(formData, "retainerPurchased"),
    additionalApproved: formValue(formData, "additionalApproved"),
    available: formValue(formData, "available"),
    used: formValue(formData, "used"),
    remaining: formValue(formData, "remaining"),
    statusCompleted: formValue(formData, "statusCompleted"),
    statusInProgress: formValue(formData, "statusInProgress"),
    statusPlanned: formValue(formData, "statusPlanned"),
  };

  const result = await saveWeeklyData(id, week, values);
  if (!result.ok) {
    return {
      status: "error",
      values,
      fieldErrors: result.fieldErrors,
      formError: result.error ?? null,
    };
  }

  revalidatePath(`/admin/dashboards/${id}/data`);
  revalidatePath("/d/[slug]", "page");
  return { status: "saved", values: toWeeklyDataFormValues(result.data) };
}
