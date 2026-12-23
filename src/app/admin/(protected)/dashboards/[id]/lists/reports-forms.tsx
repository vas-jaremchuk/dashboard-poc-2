"use client";

import { useActionState, useEffect, useState } from "react";
import type { ReportLinkRecord } from "@/lib/report-links";
import { addReportLinkAction, deleteReportLinkAction, editReportLinkAction } from "./actions";
import {
  initialAddReportLinkState,
  initialDeleteReportLinkState,
  initialEditReportLinkState,
  type ReportLinkFormValues,
} from "./state";

const inputClass =
  "mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-500 focus:outline-none";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";
const secondaryButtonClass =
  "rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-50";
const dangerButtonClass =
  "rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50";

const EMPTY_VALUES: ReportLinkFormValues = { title: "", url: "", reportDate: "" };

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="mt-1 text-sm text-red-700">
      {message}
    </p>
  );
}

function ReportLinkFields({
  idPrefix,
  values,
  fieldErrors,
  onChange,
}: {
  idPrefix: string;
  values: ReportLinkFormValues;
  fieldErrors: Partial<Record<keyof ReportLinkFormValues, string>>;
  onChange: (field: keyof ReportLinkFormValues, value: string) => void;
}) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-title`} className="block text-sm font-medium text-gray-800">
          Title
        </label>
        <input
          id={`${idPrefix}-title`}
          name="title"
          type="text"
          autoComplete="off"
          value={values.title}
          onChange={(event) => onChange("title", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.title !== undefined}
          aria-describedby={fieldErrors.title ? `${idPrefix}-title-error` : undefined}
        />
        {fieldErrors.title ? <FieldError id={`${idPrefix}-title-error`} message={fieldErrors.title} /> : null}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-url`} className="block text-sm font-medium text-gray-800">
          URL
        </label>
        <input
          id={`${idPrefix}-url`}
          name="url"
          type="url"
          autoComplete="off"
          value={values.url}
          onChange={(event) => onChange("url", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.url !== undefined}
          aria-describedby={fieldErrors.url ? `${idPrefix}-url-error` : undefined}
        />
        {fieldErrors.url ? <FieldError id={`${idPrefix}-url-error`} message={fieldErrors.url} /> : null}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-reportDate`} className="block text-sm font-medium text-gray-800">
          Report date
        </label>
        <input
          id={`${idPrefix}-reportDate`}
          name="reportDate"
          type="date"
          value={values.reportDate}
          onChange={(event) => onChange("reportDate", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.reportDate !== undefined}
          aria-describedby={fieldErrors.reportDate ? `${idPrefix}-reportDate-error` : undefined}
        />
        {fieldErrors.reportDate ? (
          <FieldError id={`${idPrefix}-reportDate-error`} message={fieldErrors.reportDate} />
        ) : null}
      </div>
    </>
  );
}

export function AddReportLinkForm({ dashboardId }: { dashboardId: string }) {
  const [state, action, pending] = useActionState(addReportLinkAction, initialAddReportLinkState);
  const [values, setValues] = useState<ReportLinkFormValues>(EMPTY_VALUES);

  useEffect(() => {
    if (state.status === "success") {
      setValues(EMPTY_VALUES);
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
      <ReportLinkFields
        idPrefix="add-report-link"
        values={values}
        fieldErrors={fieldErrors}
        onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
      />
      <div className="flex flex-col items-start gap-2">
        <div className="flex items-center gap-4">
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? "Adding…" : "Add link"}
          </button>
          {state.status === "success" ? (
            <p role="status" className="text-sm text-green-700">
              Link added.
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

function ReportLinkRow({ dashboardId, link }: { dashboardId: string; link: ReportLinkRecord }) {
  const [editing, setEditing] = useState(false);
  const [editState, editAction, editPending] = useActionState(
    editReportLinkAction,
    initialEditReportLinkState,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteReportLinkAction,
    initialDeleteReportLinkState,
  );
  const [values, setValues] = useState<ReportLinkFormValues>({
    title: link.title,
    url: link.url,
    reportDate: link.reportDate,
  });
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (editState.status === "success" && editState.linkId === link.id) {
      setEditing(false);
    }
    if (editState.status === "error" && editState.linkId === link.id) {
      setValues(editState.values);
    }
  }, [editState, link.id]);

  useEffect(() => {
    if (deleteState.status === "error") setConfirmingDelete(false);
  }, [deleteState]);

  if (deleteState.status === "success") return null;

  if (editing) {
    const fieldErrors =
      editState.status === "error" && editState.linkId === link.id ? editState.fieldErrors : {};
    const formError =
      editState.status === "error" && editState.linkId === link.id ? editState.formError : null;

    return (
      <tr>
        <td colSpan={4} className="border-t border-gray-200 bg-gray-50 p-4">
          <form action={editAction} className="grid max-w-xl gap-4" noValidate>
            <input type="hidden" name="dashboardId" value={dashboardId} />
            <input type="hidden" name="linkId" value={link.id} />
            <ReportLinkFields
              idPrefix={`edit-${link.id}`}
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
                    setValues({ title: link.title, url: link.url, reportDate: link.reportDate });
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
      <td className="py-3 pr-4 align-top text-sm text-gray-900">{link.title}</td>
      <td className="py-3 pr-4 align-top text-sm text-gray-900">
        <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">
          {link.url}
        </a>
      </td>
      <td className="py-3 pr-4 align-top text-sm text-gray-900">{link.reportDate}</td>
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
              <input type="hidden" name="linkId" value={link.id} />
              <p className="text-sm text-gray-700">Delete this link?</p>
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

export function ReportLinksList({
  dashboardId,
  reportLinks,
}: {
  dashboardId: string;
  reportLinks: ReportLinkRecord[];
}) {
  if (reportLinks.length === 0) {
    return <p className="mt-3 text-sm text-gray-600">No report links yet.</p>;
  }

  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[28rem] border-collapse text-left">
        <thead>
          <tr className="border-b border-gray-300 text-sm font-medium text-gray-800">
            <th scope="col" className="pb-2 pr-4">
              Title
            </th>
            <th scope="col" className="pb-2 pr-4">
              URL
            </th>
            <th scope="col" className="pb-2 pr-4">
              Report date
            </th>
            <th scope="col" className="pb-2">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {reportLinks.map((link) => (
            <ReportLinkRow key={link.id} dashboardId={dashboardId} link={link} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
