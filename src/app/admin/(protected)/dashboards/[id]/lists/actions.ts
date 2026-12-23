"use server";

// Server actions for /admin/dashboards/[id]/lists (Releases and Reports). Checks the admin session
// again, validates FormData through the domain modules, and revalidates the lists and public pages
// on success.
import { revalidatePath } from "next/cache";
import { getDashboardById } from "@/lib/dashboards";
import { createRelease, deleteRelease, updateRelease } from "@/lib/releases";
import { createReportLink, deleteReportLink, updateReportLink } from "@/lib/report-links";
import { requireAdminSession } from "@/lib/session";
import type {
  AddReleaseFormState,
  AddReportLinkFormState,
  DeleteReleaseFormState,
  DeleteReportLinkFormState,
  EditReleaseFormState,
  EditReportLinkFormState,
  ReleaseFormValues,
  ReportLinkFormValues,
} from "./state";

function formValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function releaseFormValues(formData: FormData): ReleaseFormValues {
  return {
    website: formValue(formData, "website"),
    releaseDate: formValue(formData, "releaseDate"),
    description: formValue(formData, "description"),
  };
}

function revalidateListsAndPublic(dashboardId: string, slug: string | null): void {
  revalidatePath(`/admin/dashboards/${dashboardId}/lists`);
  revalidatePath("/d/[slug]", "page");
  if (slug) revalidatePath(`/d/${slug}`);
}

/** Adds a release to the dashboard's list. */
export async function addReleaseAction(
  _previous: AddReleaseFormState,
  formData: FormData,
): Promise<AddReleaseFormState> {
  await requireAdminSession();

  const dashboardId = formValue(formData, "dashboardId");
  const values = releaseFormValues(formData);
  const result = await createRelease(dashboardId, values);
  if (!result.ok) {
    return {
      status: "error",
      values,
      fieldErrors: result.fieldErrors,
      formError: result.error ?? null,
    };
  }

  const dashboard = await getDashboardById(dashboardId);
  revalidateListsAndPublic(dashboardId, dashboard?.slug ?? null);
  return { status: "success" };
}

/** Updates one release row. */
export async function editReleaseAction(
  _previous: EditReleaseFormState,
  formData: FormData,
): Promise<EditReleaseFormState> {
  await requireAdminSession();

  const dashboardId = formValue(formData, "dashboardId");
  const releaseId = formValue(formData, "releaseId");
  const values = releaseFormValues(formData);
  const result = await updateRelease(dashboardId, { releaseId, ...values });
  if (!result.ok) {
    return {
      status: "error",
      releaseId,
      values,
      fieldErrors: result.fieldErrors,
      formError: result.error ?? null,
    };
  }

  const dashboard = await getDashboardById(dashboardId);
  revalidateListsAndPublic(dashboardId, dashboard?.slug ?? null);
  return { status: "success", releaseId };
}

/** Deletes one release after confirmation in the UI. */
export async function deleteReleaseAction(
  _previous: DeleteReleaseFormState,
  formData: FormData,
): Promise<DeleteReleaseFormState> {
  await requireAdminSession();

  const dashboardId = formValue(formData, "dashboardId");
  const releaseId = formValue(formData, "releaseId");
  const result = await deleteRelease(dashboardId, releaseId);
  if (!result.ok) return { status: "error", message: result.error };

  const dashboard = await getDashboardById(dashboardId);
  revalidateListsAndPublic(dashboardId, dashboard?.slug ?? null);
  return { status: "success" };
}

function reportLinkFormValues(formData: FormData): ReportLinkFormValues {
  return {
    title: formValue(formData, "title"),
    url: formValue(formData, "url"),
    reportDate: formValue(formData, "reportDate"),
  };
}

/** Adds a report link to the dashboard's list. */
export async function addReportLinkAction(
  _previous: AddReportLinkFormState,
  formData: FormData,
): Promise<AddReportLinkFormState> {
  await requireAdminSession();

  const dashboardId = formValue(formData, "dashboardId");
  const values = reportLinkFormValues(formData);
  const result = await createReportLink(dashboardId, values);
  if (!result.ok) {
    return {
      status: "error",
      values,
      fieldErrors: result.fieldErrors,
      formError: result.error ?? null,
    };
  }

  const dashboard = await getDashboardById(dashboardId);
  revalidateListsAndPublic(dashboardId, dashboard?.slug ?? null);
  return { status: "success" };
}

/** Updates one report link row. */
export async function editReportLinkAction(
  _previous: EditReportLinkFormState,
  formData: FormData,
): Promise<EditReportLinkFormState> {
  await requireAdminSession();

  const dashboardId = formValue(formData, "dashboardId");
  const linkId = formValue(formData, "linkId");
  const values = reportLinkFormValues(formData);
  const result = await updateReportLink(dashboardId, { linkId, ...values });
  if (!result.ok) {
    return {
      status: "error",
      linkId,
      values,
      fieldErrors: result.fieldErrors,
      formError: result.error ?? null,
    };
  }

  const dashboard = await getDashboardById(dashboardId);
  revalidateListsAndPublic(dashboardId, dashboard?.slug ?? null);
  return { status: "success", linkId };
}

/** Deletes one report link after confirmation in the UI. */
export async function deleteReportLinkAction(
  _previous: DeleteReportLinkFormState,
  formData: FormData,
): Promise<DeleteReportLinkFormState> {
  await requireAdminSession();

  const dashboardId = formValue(formData, "dashboardId");
  const linkId = formValue(formData, "linkId");
  const result = await deleteReportLink(dashboardId, linkId);
  if (!result.ok) return { status: "error", message: result.error };

  const dashboard = await getDashboardById(dashboardId);
  revalidateListsAndPublic(dashboardId, dashboard?.slug ?? null);
  return { status: "success" };
}
