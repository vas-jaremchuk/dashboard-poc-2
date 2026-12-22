"use server";

// Server actions for /admin/dashboards and /admin/dashboards/[id]. Every action checks the admin
// session again (not just the protected layout), validates FormData with Zod, and only
// revalidates affected pages when a write succeeded.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createDashboard,
  deleteDashboard,
  updateDashboardDetails,
  updateDashboardSettings,
} from "@/lib/dashboards";
import { requireAdminSession } from "@/lib/session";
import { canonicalWidgets } from "@/lib/widgets";
import type {
  CreateDashboardFormState,
  DashboardDetailsFormState,
  DashboardFormValues,
  DashboardSettingsFormState,
  DeleteDashboardFormState,
} from "./state";

function formValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function dashboardFormValues(formData: FormData): DashboardFormValues {
  return {
    name: formValue(formData, "name"),
    clientName: formValue(formData, "clientName"),
    slug: formValue(formData, "slug"),
    domains: formValue(formData, "domains"),
    allowedDomains: formValue(formData, "allowedDomains"),
    logoUrl: formValue(formData, "logoUrl"),
  };
}

function detailsToFormValues(details: {
  name: string;
  clientName: string;
  slug: string;
  domains: string[];
  allowedDomains: string[];
  logoUrl: string | null;
}): DashboardFormValues {
  return {
    name: details.name,
    clientName: details.clientName,
    slug: details.slug,
    domains: details.domains.join("\n"),
    allowedDomains: details.allowedDomains.join("\n"),
    logoUrl: details.logoUrl ?? "",
  };
}

function revalidateDashboardPaths(id: string | null, slug: string | null): void {
  revalidatePath("/admin/dashboards");
  if (id) revalidatePath(`/admin/dashboards/${id}`);
  revalidatePath("/d/[slug]", "page");
  if (slug) revalidatePath(`/d/${slug}`);
}

/** Creates a dashboard with all four widgets switched on, then opens its settings page. */
export async function createDashboardAction(
  _previous: CreateDashboardFormState,
  formData: FormData,
): Promise<CreateDashboardFormState> {
  await requireAdminSession();

  const values = dashboardFormValues(formData);
  const result = await createDashboard(values);
  if (!result.ok) {
    return { status: "error", values, fieldErrors: result.fieldErrors, formError: result.error ?? null };
  }

  revalidateDashboardPaths(result.id, result.slug);
  redirect(`/admin/dashboards/${result.id}`);
}

/** Saves the editable details of a dashboard. */
export async function updateDashboardDetailsAction(
  _previous: DashboardDetailsFormState,
  formData: FormData,
): Promise<DashboardDetailsFormState> {
  await requireAdminSession();

  const id = formValue(formData, "id");
  const values = dashboardFormValues(formData);
  const result = await updateDashboardDetails(id, values);
  if (!result.ok) {
    return {
      status: "error",
      values,
      fieldErrors: result.fieldErrors,
      formError: result.error ?? null,
    };
  }

  revalidateDashboardPaths(result.id, result.slug);
  return { status: "saved", values: detailsToFormValues(result.details) };
}

/** Saves the Published switch and the four widget switches together. */
export async function updateDashboardSettingsAction(
  _previous: DashboardSettingsFormState,
  formData: FormData,
): Promise<DashboardSettingsFormState> {
  await requireAdminSession();

  const id = formValue(formData, "id");
  const published = formData.get("published") !== null;
  const rawWidgets = formData.getAll("widgets").filter((value): value is string => typeof value === "string");
  const values = { published, enabledWidgets: canonicalWidgets(rawWidgets) };

  const result = await updateDashboardSettings(id, { published, enabledWidgets: rawWidgets });
  if (!result.ok) {
    return { status: "error", values, message: result.error };
  }

  revalidateDashboardPaths(id, null);
  return { status: "saved", values };
}

/** Deletes a dashboard after the inline confirmation, then returns to the list. */
export async function deleteDashboardAction(
  _previous: DeleteDashboardFormState,
  formData: FormData,
): Promise<DeleteDashboardFormState> {
  await requireAdminSession();

  const id = formValue(formData, "id");
  const result = await deleteDashboard(id);
  if (!result.ok) return { status: "error", message: result.error };

  revalidateDashboardPaths(id, null);
  redirect("/admin/dashboards");
}
