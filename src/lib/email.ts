// Email sending. All mail in the app goes through sendEmail(), so the provider (Resend in the PoC,
// SendGrid later) can be swapped in one place. The Resend client is created on first send, not at
// import time, so `next build` works without email secrets.
import { Resend } from "resend";
import { serverEnv } from "@/lib/env";

/** The general error shown to callers when a message could not be sent. Never a provider detail. */
export const EMAIL_SEND_ERROR = "Could not send email.";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type SendEmailResult = { ok: true; id: string } | { ok: false; error: string };

export interface SignInEmailInput {
  code: string;
  magicLink: string;
  /** How long the code and link stay valid, in hours. Defaults to 24 (docs/spec.md). */
  expiresInHours?: number;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const SIGN_IN_SUBJECT = "Sign in to Reporting Dashboard";
const DEFAULT_EXPIRES_IN_HOURS = 24;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Renders the sign-in email (6-digit code and magic link) for admins and viewers, as HTML and plain
 * text. Pure, so it can be unit-tested and reused by RD-03 and RD-08.
 */
export function renderSignInEmail({
  code,
  magicLink,
  expiresInHours = DEFAULT_EXPIRES_IN_HOURS,
}: SignInEmailInput): RenderedEmail {
  const hoursLabel = expiresInHours === 1 ? "1 hour" : `${expiresInHours} hours`;
  const safeCode = escapeHtml(code);
  const safeLink = escapeHtml(magicLink);
  const safeHours = escapeHtml(hoursLabel);

  const text = [
    "Here is your sign-in code for Reporting Dashboard:",
    "",
    `  ${code}`,
    "",
    "Or open this link to sign in:",
    magicLink,
    "",
    `The code and link are valid for ${hoursLabel} and can be used once.`,
    "If you did not ask to sign in, you can ignore this email.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="font-family: Arial, Helvetica, sans-serif; color: #111827; line-height: 1.5;">
    <p>Here is your sign-in code for Reporting Dashboard:</p>
    <p style="font-size: 24px; font-weight: bold; letter-spacing: 4px; margin: 16px 0;">${safeCode}</p>
    <p>Or <a href="${safeLink}">open this link to sign in</a>.</p>
    <p>The code and link are valid for ${safeHours} and can be used once.</p>
    <p>If you did not ask to sign in, you can ignore this email.</p>
  </body>
</html>`;

  return { subject: SIGN_IN_SUBJECT, html, text };
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function logSendFailure(intendedTo: string, actualTo: string, detail: string): void {
  const destination = actualTo === intendedTo ? intendedTo : `${actualTo} (for ${intendedTo})`;
  console.error(`[email] Failed to send email to ${destination}: ${detail}`);
}

/**
 * Sends one email through Resend. In the PoC, when EMAIL_DEV_REDIRECT is set, every message goes to
 * that address with the intended recipient in the subject line. Failures are logged and returned as
 * a general error; this function never throws and never exposes provider details or a stack trace.
 */
export async function sendEmail(message: EmailMessage): Promise<SendEmailResult> {
  const env = serverEnv();
  const redirectTo = env.EMAIL_DEV_REDIRECT.trim();
  const to = redirectTo || message.to;
  const subject = redirectTo ? `[${message.to}] ${message.subject}` : message.subject;

  try {
    if (!env.RESEND_API_KEY) {
      throw new Error("RESEND_API_KEY is not set");
    }
    const resend = new Resend(env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to,
      subject,
      html: message.html,
      text: message.text,
    });

    if (error) {
      logSendFailure(message.to, to, error.message);
      return { ok: false, error: EMAIL_SEND_ERROR };
    }
    if (!data?.id) {
      logSendFailure(message.to, to, "Resend returned no email id");
      return { ok: false, error: EMAIL_SEND_ERROR };
    }
    return { ok: true, id: data.id };
  } catch (error) {
    logSendFailure(message.to, to, errorDetail(error));
    return { ok: false, error: EMAIL_SEND_ERROR };
  }
}

/** Renders and sends the sign-in email (code + magic link) through sendEmail(). */
export async function sendSignInEmail({
  to,
  code,
  magicLink,
  expiresInHours,
}: SignInEmailInput & { to: string }): Promise<SendEmailResult> {
  const rendered = renderSignInEmail({ code, magicLink, expiresInHours });
  return sendEmail({ to, ...rendered });
}
