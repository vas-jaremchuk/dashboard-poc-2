"use client";

import { useActionState, useEffect, useState } from "react";
import { SIGN_IN_SENT_MESSAGE, VIEWER_SIGN_IN_PROMPT } from "@/lib/auth-messages";
import { requestViewerSignInAction, verifyViewerCodeAction } from "./actions";
import { initialViewerRequestState, initialViewerVerifyState } from "./state";

const inputClass =
  "mt-1 w-full rounded-lg border border-control bg-card px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const buttonClass =
  "rounded-full bg-ink px-5 py-[9px] text-sm font-medium text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50";
const linkErrorClass = "rounded-lg border border-negative bg-card px-3 py-2 text-sm text-negative";
const noticeClass = "rounded-lg border border-line bg-subtle px-3 py-2 text-sm text-ink";
const fieldErrorClass = "mt-1 text-sm text-negative";

interface ViewerEmailFormProps {
  slug: string;
  /** Message for a refused magic link (?error=link), or null. */
  linkError?: string | null;
}

export function ViewerEmailForm({ slug, linkError = null }: ViewerEmailFormProps) {
  const [requestState, requestAction, requestPending] = useActionState(
    requestViewerSignInAction,
    initialViewerRequestState,
  );
  const [emailForCode, setEmailForCode] = useState<string | null>(null);

  useEffect(() => {
    if (requestState.status === "sent") setEmailForCode(requestState.email);
  }, [requestState]);

  if (emailForCode) {
    return (
      <ViewerCodeForm
        key={emailForCode}
        slug={slug}
        fixedEmail={emailForCode}
        onUseDifferentEmail={() => setEmailForCode(null)}
      />
    );
  }

  const fieldError = requestState.status === "error" ? requestState.fieldError : null;

  return (
    <div className="space-y-4">
      {linkError ? (
        <p role="alert" className={linkErrorClass}>
          {linkError}
        </p>
      ) : null}
      <p className="text-muted">{VIEWER_SIGN_IN_PROMPT}</p>
      <form action={requestAction} className="space-y-4" noValidate>
        <input type="hidden" name="slug" value={slug} />
        <div>
          <label htmlFor="viewer-email" className="block text-sm font-medium text-ink">
            Email
          </label>
          <input
            id="viewer-email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={requestState.status === "error" ? requestState.email : ""}
            className={inputClass}
            aria-invalid={fieldError !== null}
            aria-describedby={fieldError !== null ? "viewer-email-error" : undefined}
          />
          {fieldError ? (
            <p id="viewer-email-error" className={fieldErrorClass}>
              {fieldError}
            </p>
          ) : null}
        </div>
        <button type="submit" disabled={requestPending} className={buttonClass}>
          {requestPending ? "Sending…" : "Send code and link"}
        </button>
      </form>
    </div>
  );
}

interface ViewerCodeFormProps {
  slug: string;
  /** When set, the email is fixed (just sent to) and shown as a hidden field. */
  fixedEmail?: string;
  /** Initial value for the visible email field on the code-entry page. */
  defaultEmail?: string;
  /** Message for a refused magic link (?error=link), or null. */
  linkError?: string | null;
  onUseDifferentEmail?: () => void;
}

export function ViewerCodeForm({
  slug,
  fixedEmail,
  defaultEmail = "",
  linkError = null,
  onUseDifferentEmail,
}: ViewerCodeFormProps) {
  const [state, action, pending] = useActionState(verifyViewerCodeAction, initialViewerVerifyState);
  const emailError = state.status === "error" && state.field === "email" ? state.message : null;
  const codeError = state.status === "error" && state.field === "code" ? state.message : null;

  return (
    <div className="space-y-4">
      {linkError ? (
        <p role="alert" className={linkErrorClass}>
          {linkError}
        </p>
      ) : null}
      {fixedEmail ? (
        <p role="status" className={noticeClass}>
          {SIGN_IN_SENT_MESSAGE}
        </p>
      ) : null}
      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="slug" value={slug} />
        {fixedEmail ? (
          <input type="hidden" name="email" value={fixedEmail} />
        ) : (
          <div>
            <label htmlFor="viewer-code-email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <input
              id="viewer-code-email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={defaultEmail}
              className={inputClass}
              aria-invalid={emailError !== null}
              aria-describedby={emailError !== null ? "viewer-code-email-error" : undefined}
            />
            {emailError ? (
              <p id="viewer-code-email-error" className={fieldErrorClass}>
                {emailError}
              </p>
            ) : null}
          </div>
        )}
        <div>
          <label htmlFor="viewer-code" className="block text-sm font-medium text-ink">
            6-digit code
          </label>
          <input
            id="viewer-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            className={inputClass}
            aria-invalid={codeError !== null}
            aria-describedby={codeError !== null ? "viewer-code-error" : undefined}
          />
          {codeError ? (
            <p id="viewer-code-error" className={fieldErrorClass}>
              {codeError}
            </p>
          ) : null}
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Opening…" : "Open dashboard"}
        </button>
      </form>
      {fixedEmail ? (
        <p className="text-sm text-muted">
          Sent to <span className="font-medium text-ink">{fixedEmail}</span>.{" "}
          {onUseDifferentEmail ? (
            <button type="button" onClick={onUseDifferentEmail} className="underline hover:text-ink">
              Use a different email
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
