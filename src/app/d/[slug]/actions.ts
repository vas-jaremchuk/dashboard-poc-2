"use server";

// Server actions for viewer access on /d/[slug] and /d/[slug]/verify. Every input is validated with
// Zod; errors stay next to the field and nothing is stored, sent or claimed while a form has errors.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE } from "@/lib/auth-messages";
import { normalizedEmailSchema, signInCodeSchema } from "@/lib/auth-schemas";
import { dashboardSlugSchema } from "@/lib/dashboards";
import { setViewerSessionCookie } from "@/lib/session";
import { requestViewerSignIn, signInViewerWithCode, viewerDashboardPath } from "@/lib/viewer-auth";
import type { ViewerRequestState, ViewerVerifyState } from "./state";

function formValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Asks for a viewer code and magic link for one dashboard. Always reports success for a valid
 * address, whether or not the address or dashboard has access; only a malformed address shows a
 * field error.
 */
export async function requestViewerSignInAction(
  _previous: ViewerRequestState,
  formData: FormData,
): Promise<ViewerRequestState> {
  const rawEmail = formValue(formData, "email");
  const parsedEmail = normalizedEmailSchema.safeParse(rawEmail);
  if (!parsedEmail.success) {
    return { status: "error", email: rawEmail, fieldError: INVALID_EMAIL_MESSAGE };
  }

  const result = await requestViewerSignIn({
    slug: formValue(formData, "slug"),
    email: parsedEmail.data,
  });
  if (!result.ok) {
    return { status: "error", email: parsedEmail.data, fieldError: result.fieldError };
  }

  return { status: "sent", email: parsedEmail.data };
}

/** Checks the 6-digit code for this dashboard and starts a viewer session bound to it. */
export async function verifyViewerCodeAction(
  _previous: ViewerVerifyState,
  formData: FormData,
): Promise<ViewerVerifyState> {
  const parsedEmail = normalizedEmailSchema.safeParse(formValue(formData, "email"));
  if (!parsedEmail.success) {
    return { status: "error", field: "email", message: INVALID_EMAIL_MESSAGE };
  }

  const parsedCode = signInCodeSchema.safeParse({
    email: parsedEmail.data,
    code: formValue(formData, "code"),
  });
  if (!parsedCode.success) {
    return { status: "error", field: "code", message: INVALID_CODE_MESSAGE };
  }

  const parsedSlug = dashboardSlugSchema.safeParse(formValue(formData, "slug"));
  if (!parsedSlug.success) {
    return { status: "error", field: "code", message: INVALID_CODE_MESSAGE };
  }

  const result = await signInViewerWithCode({
    slug: parsedSlug.data,
    email: parsedCode.data.email,
    code: parsedCode.data.code,
  });
  if (!result.ok) return { status: "error", field: "code", message: result.error };

  await setViewerSessionCookie({
    email: result.email,
    dashboardId: result.dashboardId,
    expiresAt: result.expiresAt,
  });
  const requestHeaders = await headers();
  redirect(
    viewerDashboardPath({
      host: requestHeaders.get("host") ?? "",
      domains: result.domains,
      slug: result.slug,
    }),
  );
}
