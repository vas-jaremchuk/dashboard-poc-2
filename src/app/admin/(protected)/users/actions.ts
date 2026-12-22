"use server";

// Server actions for /admin/users. Both check the admin session again (not just the protected
// layout), validate FormData with Zod, and only revalidate the page when a write succeeded.
import { revalidatePath } from "next/cache";
import { addAdminUser, addAdminUserSchema, deleteAdminUser, deleteAdminUserSchema } from "@/lib/admin-users";
import { INVALID_EMAIL_MESSAGE } from "@/lib/auth-messages";
import { requireAdminSession } from "@/lib/session";
import type { AddAdminUserFormState, DeleteAdminUserFormState } from "./state";

function formValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Adds an admin by email; validation and domain errors stay next to the email field. */
export async function addAdminUserAction(
  _previous: AddAdminUserFormState,
  formData: FormData,
): Promise<AddAdminUserFormState> {
  await requireAdminSession();

  const rawEmail = formValue(formData, "email");
  const parsed = addAdminUserSchema.safeParse({ email: rawEmail });
  if (!parsed.success) return { status: "error", email: rawEmail, fieldError: INVALID_EMAIL_MESSAGE };

  const result = await addAdminUser(parsed.data.email);
  if (!result.ok) return { status: "error", email: parsed.data.email, fieldError: result.fieldError };

  revalidatePath("/admin/users");
  return { status: "success", email: result.email };
}

/** Deletes one admin; self, superuser and last-admin refusals are enforced on the server. */
export async function deleteAdminUserAction(
  _previous: DeleteAdminUserFormState,
  formData: FormData,
): Promise<DeleteAdminUserFormState> {
  const session = await requireAdminSession();

  const parsed = deleteAdminUserSchema.safeParse({ email: formValue(formData, "email") });
  if (!parsed.success) return { status: "error", message: INVALID_EMAIL_MESSAGE };

  const result = await deleteAdminUser({ email: parsed.data.email, actorEmail: session.email });
  if (!result.ok) return { status: "error", message: result.error };

  revalidatePath("/admin/users");
  return { status: "success" };
}
