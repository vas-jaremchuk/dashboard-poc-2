"use client";

import { useActionState, useEffect, useState } from "react";
import type { ReleaseRecord } from "@/lib/releases";
import { addReleaseAction, deleteReleaseAction, editReleaseAction } from "./actions";
import {
  initialAddReleaseState,
  initialDeleteReleaseState,
  initialEditReleaseState,
  type ReleaseFormValues,
} from "./state";

const inputClass =
  "mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-500 focus:outline-none";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";
const secondaryButtonClass =
  "rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-50";
const dangerButtonClass =
  "rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50";

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="mt-1 text-sm text-red-700">
      {message}
    </p>
  );
}

function ReleaseFields({
  idPrefix,
  values,
  fieldErrors,
  onChange,
}: {
  idPrefix: string;
  values: ReleaseFormValues;
  fieldErrors: Partial<Record<keyof ReleaseFormValues, string>>;
  onChange: (field: keyof ReleaseFormValues, value: string) => void;
}) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-website`} className="block text-sm font-medium text-gray-800">
          Website
        </label>
        <input
          id={`${idPrefix}-website`}
          name="website"
          type="url"
          autoComplete="off"
          value={values.website}
          onChange={(event) => onChange("website", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.website !== undefined}
          aria-describedby={fieldErrors.website ? `${idPrefix}-website-error` : undefined}
        />
        {fieldErrors.website ? (
          <FieldError id={`${idPrefix}-website-error`} message={fieldErrors.website} />
        ) : null}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-releaseDate`} className="block text-sm font-medium text-gray-800">
          Date
        </label>
        <input
          id={`${idPrefix}-releaseDate`}
          name="releaseDate"
          type="date"
          value={values.releaseDate}
          onChange={(event) => onChange("releaseDate", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.releaseDate !== undefined}
          aria-describedby={fieldErrors.releaseDate ? `${idPrefix}-releaseDate-error` : undefined}
        />
        {fieldErrors.releaseDate ? (
          <FieldError id={`${idPrefix}-releaseDate-error`} message={fieldErrors.releaseDate} />
        ) : null}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-description`} className="block text-sm font-medium text-gray-800">
          Description
        </label>
        <input
          id={`${idPrefix}-description`}
          name="description"
          type="text"
          autoComplete="off"
          value={values.description}
          onChange={(event) => onChange("description", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.description !== undefined}
          aria-describedby={fieldErrors.description ? `${idPrefix}-description-error` : undefined}
        />
        {fieldErrors.description ? (
          <FieldError id={`${idPrefix}-description-error`} message={fieldErrors.description} />
        ) : null}
      </div>
    </>
  );
}

export function AddReleaseForm({ dashboardId }: { dashboardId: string }) {
  const [state, action, pending] = useActionState(addReleaseAction, initialAddReleaseState);
  const [values, setValues] = useState<ReleaseFormValues>({
    website: "",
    releaseDate: "",
    description: "",
  });

  useEffect(() => {
    if (state.status === "success") {
      setValues({ website: "", releaseDate: "", description: "" });
    }
    if (state.status === "error") {
      setValues(state.values);
    }
  }, [state]);

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const formError = state.status === "error" ? state.formError : null;

  return (
    <form action={action} className="max-w-xl space-y-4" noValidate>
      <input type="hidden" name="dashboardId" value={dashboardId} />
      <ReleaseFields
        idPrefix="add-release"
        values={values}
        fieldErrors={fieldErrors}
        onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
      />
      <div className="flex flex-col items-start gap-2">
        <div className="flex items-center gap-4">
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? "Adding…" : "Add release"}
          </button>
          {state.status === "success" ? (
            <p role="status" className="text-sm text-green-700">
              Release added.
            </p>
          ) : null}
        </div>
        {formError ? (
          <p role="alert" className="text-sm text-red-700">
            {formError}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function ReleaseRow({ dashboardId, release }: { dashboardId: string; release: ReleaseRecord }) {
  const [editing, setEditing] = useState(false);
  const [editState, editAction, editPending] = useActionState(editReleaseAction, initialEditReleaseState);
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteReleaseAction,
    initialDeleteReleaseState,
  );
  const [values, setValues] = useState<ReleaseFormValues>({
    website: release.website,
    releaseDate: release.releaseDate,
    description: release.description,
  });
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (editState.status === "success" && editState.releaseId === release.id) {
      setEditing(false);
    }
    if (editState.status === "error" && editState.releaseId === release.id) {
      setValues(editState.values);
    }
  }, [editState, release.id]);

  useEffect(() => {
    if (deleteState.status === "error") setConfirmingDelete(false);
  }, [deleteState]);

  if (deleteState.status === "success") return null;

  if (editing) {
    const fieldErrors =
      editState.status === "error" && editState.releaseId === release.id ? editState.fieldErrors : {};
    const formError =
      editState.status === "error" && editState.releaseId === release.id ? editState.formError : null;

    return (
      <tr>
        <td colSpan={4} className="border-t border-gray-200 bg-gray-50 p-4">
          <form action={editAction} className="grid max-w-xl gap-4" noValidate>
            <input type="hidden" name="dashboardId" value={dashboardId} />
            <input type="hidden" name="releaseId" value={release.id} />
            <ReleaseFields
              idPrefix={`edit-${release.id}`}
              values={values}
              fieldErrors={fieldErrors}
              onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
            />
            <div className="flex flex-col items-start gap-2">
              <div className="flex items-center gap-2">
                <button type="submit" disabled={editPending} className={buttonClass}>
                  {editPending ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  disabled={editPending}
                  onClick={() => {
                    setEditing(false);
                    setValues({
                      website: release.website,
                      releaseDate: release.releaseDate,
                      description: release.description,
                    });
                  }}
                  className={secondaryButtonClass}
                >
                  Cancel
                </button>
              </div>
              {formError ? (
                <p role="alert" className="text-sm text-red-700">
                  {formError}
                </p>
              ) : null}
            </div>
          </form>
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-t border-gray-200">
      <td className="py-3 pr-4 align-top text-sm text-gray-900">
        <a
          href={release.website}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline"
        >
          {release.website}
        </a>
      </td>
      <td className="py-3 pr-4 align-top text-sm text-gray-900">{release.releaseDate}</td>
      <td className="py-3 pr-4 align-top text-sm text-gray-900">{release.description}</td>
      <td className="py-3 align-top">
        <div className="flex flex-col items-start gap-2">
          <button type="button" onClick={() => setEditing(true)} className={secondaryButtonClass}>
            Edit
          </button>
          {!confirmingDelete ? (
            <button type="button" onClick={() => setConfirmingDelete(true)} className={dangerButtonClass}>
              Delete
            </button>
          ) : (
            <form action={deleteAction} className="flex flex-col items-start gap-2">
              <input type="hidden" name="dashboardId" value={dashboardId} />
              <input type="hidden" name="releaseId" value={release.id} />
              <p className="text-sm text-gray-700">Delete this release?</p>
              <div className="flex items-center gap-2">
                <button type="submit" disabled={deletePending} className={dangerButtonClass}>
                  {deletePending ? "Deleting…" : "Confirm delete"}
                </button>
                <button
                  type="button"
                  disabled={deletePending}
                  onClick={() => setConfirmingDelete(false)}
                  className={secondaryButtonClass}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {deleteState.status === "error" ? (
            <p role="alert" className="text-sm text-red-700">
              {deleteState.message}
            </p>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

export function ReleasesList({ dashboardId, releases }: { dashboardId: string; releases: ReleaseRecord[] }) {
  if (releases.length === 0) {
    return <p className="mt-3 text-sm text-gray-600">No releases yet.</p>;
  }

  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-left">
        <thead>
          <tr className="border-b border-gray-300 text-sm font-medium text-gray-800">
            <th scope="col" className="pb-2 pr-4">
              Website
            </th>
            <th scope="col" className="pb-2 pr-4">
              Date
            </th>
            <th scope="col" className="pb-2 pr-4">
              Description
            </th>
            <th scope="col" className="pb-2">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {releases.map((release) => (
            <ReleaseRow key={release.id} dashboardId={dashboardId} release={release} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
