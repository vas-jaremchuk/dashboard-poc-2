"use client";

import { useActionState, useEffect, useState } from "react";
import { SIGN_IN_SENT_MESSAGE } from "@/lib/auth-messages";
import { requestAdminSignInAction, verifyAdminCodeAction } from "./actions";
import { initialRequestSignInState, initialVerifyCodeState } from "./state";

const inputClass =
  "mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-500 focus:outline-none";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";

interface LoginFormsProps {
  /** Message for a refused magic link (?error=link), or null. */
  linkError: string | null;
}

export function LoginForms({ linkError }: LoginFormsProps) {
  const [requestState, requestAction, requestPending] = useActionState(
    requestAdminSignInAction,
    initialRequestSignInState,
  );
  const [emailForCode, setEmailForCode] = useState<string | null>(null);

  useEffect(() => {
    if (requestState.status === "sent") setEmailForCode(requestState.email);
  }, [requestState]);

  if (emailForCode) {
    return (
      <CodeForm key={emailForCode} email={emailForCode} onUseDifferentEmail={() => setEmailForCode(null)} />
    );
  }

  const fieldError = requestState.status === "error" ? requestState.fieldError : null;

  return (
    <div className="space-y-4">
      {linkError ? (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {linkError}
        </p>
      ) : null}
      <p className="text-sm text-gray-600">
        Enter your admin email. We will send you a 6-digit code and a magic link.
      </p>
      <form action={requestAction} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-800">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={requestState.status === "error" ? requestState.email : ""}
            className={inputClass}
            aria-invalid={fieldError !== null}
            aria-describedby={fieldError !== null ? "email-error" : undefined}
          />
          {fieldError ? (
            <p id="email-error" className="mt-1 text-sm text-red-700">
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

interface CodeFormProps {
  email: string;
  onUseDifferentEmail: () => void;
}

function CodeForm({ email, onUseDifferentEmail }: CodeFormProps) {
  const [state, action, pending] = useActionState(verifyAdminCodeAction, initialVerifyCodeState);
  const message = state.status === "error" ? state.message : null;

  return (
    <div className="space-y-4">
      <p className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800">
        {SIGN_IN_SENT_MESSAGE}
      </p>
      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="email" value={email} />
        <div>
          <label htmlFor="code" className="block text-sm font-medium text-gray-800">
            6-digit code
          </label>
          <input
            id="code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            className={inputClass}
            aria-invalid={message !== null}
            aria-describedby={message !== null ? "code-error" : undefined}
          />
          {message ? (
            <p id="code-error" className="mt-1 text-sm text-red-700">
              {message}
            </p>
          ) : null}
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="text-sm text-gray-600">
        Sent to <span className="font-medium text-gray-900">{email}</span>.{" "}
        <button type="button" onClick={onUseDifferentEmail} className="underline hover:text-gray-900">
          Use a different email
        </button>
      </p>
    </div>
  );
}
