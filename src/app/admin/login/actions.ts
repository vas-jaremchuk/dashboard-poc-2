"use server";

// Server actions for /admin/login. Both inputs are validated with Zod; errors stay next to the
// field and nothing is stored or sent while the form has errors.
import { redirect } from "next/navigation";
import {
  requestAdminSignIn,
  signInAdminWithCode,
  signInCodeSchema,
  signInEmailSchema,
} from "@/lib/admin-auth";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE } from "@/lib/auth-messages";
import { setAdminSessionCookie } from "@/lib/session";
import type { RequestSignInState, VerifyCodeState } from "./state";

function formValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Asks for a code and magic link. Always reports success for a valid address, whether or not the
 * address may sign in; only a malformed address shows a field error.
 */
export async function requestAdminSignInAction(
  _previous: RequestSignInState,
  formData: FormData,
): Promise<RequestSignInState> {
  const rawEmail = formValue(formData, "email");
  const parsed = signInEmailSchema.safeParse({ email: rawEmail });
  if (!parsed.success) return { status: "error", email: rawEmail, fieldError: INVALID_EMAIL_MESSAGE };

  const result = await requestAdminSignIn(parsed.data.email);
  if (!result.ok) return { status: "error", email: parsed.data.email, fieldError: result.fieldError };

  return { status: "sent", email: parsed.data.email };
}

/** Checks the 6-digit code and starts a 7-day admin session. */
export async function verifyAdminCodeAction(
  _previous: VerifyCodeState,
  formData: FormData,
): Promise<VerifyCodeState> {
  const parsed = signInCodeSchema.safeParse({
    email: formValue(formData, "email"),
    code: formValue(formData, "code"),
  });
  if (!parsed.success) return { status: "error", message: INVALID_CODE_MESSAGE };

  const result = await signInAdminWithCode(parsed.data);
  if (!result.ok) return { status: "error", message: result.error };

  await setAdminSessionCookie(result.email);
  redirect("/admin");
}
