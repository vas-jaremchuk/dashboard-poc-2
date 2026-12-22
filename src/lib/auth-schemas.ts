// Shared sign-in input shapes for admins and viewers (docs/spec.md, "Email code flow"). Emails are
// normalised (trimmed, lower-cased) before validation, and the code is exactly six digits.
import { z } from "zod";
import { INVALID_CODE_MESSAGE, INVALID_EMAIL_MESSAGE } from "@/lib/auth-messages";

/** A normalised sign-in email: trimmed, lower-cased and valid. */
export const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: INVALID_EMAIL_MESSAGE }));

export const signInEmailSchema = z.object({ email: normalizedEmailSchema });

export const signInCodeSchema = z.object({
  email: normalizedEmailSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: INVALID_CODE_MESSAGE }),
});
