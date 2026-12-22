"use client";

import { useActionState, useEffect, useState } from "react";
import { addAdminUserAction, deleteAdminUserAction } from "./actions";
import { initialAddAdminUserState, initialDeleteAdminUserState } from "./state";

const inputClass =
  "mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-500 focus:outline-none";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";
const secondaryButtonClass =
  "rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-50";
const dangerButtonClass =
  "rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50";

/** Form to add an admin by email, with the error shown next to the field. */
export function AddAdminUserForm() {
  const [state, action, pending] = useActionState(addAdminUserAction, initialAddAdminUserState);
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (state.status === "success") setEmail("");
  }, [state]);

  const fieldError = state.status === "error" ? state.fieldError : null;

  return (
    <form action={action} className="space-y-4" noValidate>
      <div>
        <label htmlFor="add-admin-email" className="block text-sm font-medium text-gray-800">
          Email
        </label>
        <input
          id="add-admin-email"
          name="email"
          type="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
          aria-invalid={fieldError !== null}
          aria-describedby={fieldError !== null ? "add-admin-email-error" : undefined}
        />
        {fieldError ? (
          <p id="add-admin-email-error" className="mt-1 text-sm text-red-700">
            {fieldError}
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Adding…" : "Add admin"}
        </button>
        {state.status === "success" ? (
          <p role="status" className="text-sm text-green-700">
            Added {state.email}.
          </p>
        ) : null}
      </div>
    </form>
  );
}

/** Delete button that first asks for confirmation inline, then submits the server action. */
export function DeleteAdminUserControl({ email }: { email: string }) {
  const [state, action, pending] = useActionState(deleteAdminUserAction, initialDeleteAdminUserState);
  const [confirming, setConfirming] = useState(false);
  const error = state.status === "error" ? state.message : null;

  useEffect(() => {
    if (state.status === "error") setConfirming(false);
  }, [state]);

  if (state.status === "success") return null;

  if (!confirming) {
    return (
      <div className="flex flex-col items-start gap-1">
        <button type="button" onClick={() => setConfirming(true)} className={dangerButtonClass}>
          Delete
        </button>
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="email" value={email} />
      <p className="text-sm text-gray-700">Delete {email}?</p>
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className={dangerButtonClass}>
          {pending ? "Deleting…" : "Confirm delete"}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className={secondaryButtonClass}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
