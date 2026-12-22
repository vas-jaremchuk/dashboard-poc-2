"use client";

import { useActionState, useEffect, useState } from "react";
import type { DashboardFieldErrors } from "@/lib/dashboards";
import { WIDGET_DEFINITIONS } from "@/lib/widgets";
import {
  createDashboardAction,
  deleteDashboardAction,
  updateDashboardDetailsAction,
  updateDashboardSettingsAction,
} from "./actions";
import {
  type DashboardFormValues,
  type DashboardSettingsValues,
  emptyDashboardFormValues,
  initialCreateDashboardState,
  initialDashboardDetailsState,
  initialDashboardSettingsState,
  initialDeleteDashboardState,
} from "./state";

const inputClass =
  "mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-500 focus:outline-none";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";
const secondaryButtonClass =
  "rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-50";
const dangerButtonClass =
  "rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50";

function DashboardFields({
  idPrefix,
  values,
  fieldErrors,
  onChange,
}: {
  idPrefix: string;
  values: DashboardFormValues;
  fieldErrors: DashboardFieldErrors;
  onChange: (field: keyof DashboardFormValues, value: string) => void;
}) {
  const error = (field: keyof DashboardFieldErrors) => {
    const message = fieldErrors[field];
    if (!message) return null;
    return (
      <p id={`${idPrefix}-${field}-error`} className="mt-1 text-sm text-red-700">
        {message}
      </p>
    );
  };
  const describedBy = (field: keyof DashboardFieldErrors) =>
    fieldErrors[field] ? `${idPrefix}-${field}-error` : undefined;

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={`${idPrefix}-name`} className="block text-sm font-medium text-gray-800">
          Name
        </label>
        <input
          id={`${idPrefix}-name`}
          name="name"
          type="text"
          value={values.name}
          onChange={(event) => onChange("name", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.name !== undefined}
          aria-describedby={describedBy("name")}
        />
        {error("name")}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-clientName`} className="block text-sm font-medium text-gray-800">
          Client name
        </label>
        <input
          id={`${idPrefix}-clientName`}
          name="clientName"
          type="text"
          value={values.clientName}
          onChange={(event) => onChange("clientName", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.clientName !== undefined}
          aria-describedby={describedBy("clientName")}
        />
        {error("clientName")}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-slug`} className="block text-sm font-medium text-gray-800">
          URL slug
        </label>
        <input
          id={`${idPrefix}-slug`}
          name="slug"
          type="text"
          autoComplete="off"
          value={values.slug}
          onChange={(event) => onChange("slug", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.slug !== undefined}
          aria-describedby={describedBy("slug") ?? `${idPrefix}-slug-help`}
        />
        <p id={`${idPrefix}-slug-help`} className="mt-1 text-xs text-gray-500">
          Lowercase letters, numbers and single hyphens. Shown at /d/[slug].
        </p>
        {error("slug")}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-domains`} className="block text-sm font-medium text-gray-800">
          Domains
        </label>
        <textarea
          id={`${idPrefix}-domains`}
          name="domains"
          rows={3}
          value={values.domains}
          onChange={(event) => onChange("domains", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.domains !== undefined}
          aria-describedby={describedBy("domains") ?? `${idPrefix}-domains-help`}
        />
        <p id={`${idPrefix}-domains-help`} className="mt-1 text-xs text-gray-500">
          Optional. A vercel.app alias, a real domain, or both, one per line or separated by commas. Each
          domain can belong to only one dashboard.
        </p>
        {error("domains")}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-allowedDomains`} className="block text-sm font-medium text-gray-800">
          Allowed viewer email domains
        </label>
        <textarea
          id={`${idPrefix}-allowedDomains`}
          name="allowedDomains"
          rows={4}
          value={values.allowedDomains}
          onChange={(event) => onChange("allowedDomains", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.allowedDomains !== undefined}
          aria-describedby={describedBy("allowedDomains") ?? `${idPrefix}-allowedDomains-help`}
        />
        <p id={`${idPrefix}-allowedDomains-help`} className="mt-1 text-xs text-gray-500">
          One domain per line or separated by commas, for example organogenesis.com. Stored lower-case without
          @.
        </p>
        {error("allowedDomains")}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-logoUrl`} className="block text-sm font-medium text-gray-800">
          Logo URL (optional)
        </label>
        <input
          id={`${idPrefix}-logoUrl`}
          name="logoUrl"
          type="url"
          placeholder="https://"
          value={values.logoUrl}
          onChange={(event) => onChange("logoUrl", event.target.value)}
          className={inputClass}
          aria-invalid={fieldErrors.logoUrl !== undefined}
          aria-describedby={describedBy("logoUrl")}
        />
        {error("logoUrl")}
      </div>
    </div>
  );
}

function DetailsError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {message}
    </p>
  );
}

/** Form to create a dashboard on /admin/dashboards. On success the action redirects to settings. */
export function CreateDashboardForm() {
  const [state, action, pending] = useActionState(createDashboardAction, initialCreateDashboardState);
  const [values, setValues] = useState<DashboardFormValues>(emptyDashboardFormValues);

  useEffect(() => {
    if (state.status === "error") setValues(state.values);
  }, [state]);

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const formError = state.status === "error" ? state.formError : null;

  return (
    <form action={action} className="space-y-4" noValidate>
      <DashboardFields
        idPrefix="dashboard-create"
        values={values}
        fieldErrors={fieldErrors}
        onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
      />
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Creating…" : "Create dashboard"}
        </button>
        <DetailsError message={formError} />
      </div>
    </form>
  );
}

/** Form to edit a dashboard's details (not its publish/widget switches). */
export function DashboardDetailsForm({
  dashboardId,
  initialValues,
}: {
  dashboardId: string;
  initialValues: DashboardFormValues;
}) {
  const [state, action, pending] = useActionState(updateDashboardDetailsAction, initialDashboardDetailsState);
  const [values, setValues] = useState<DashboardFormValues>(initialValues);

  useEffect(() => {
    if (state.status === "error" || state.status === "saved") setValues(state.values);
  }, [state]);

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const formError = state.status === "error" ? state.formError : null;

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="id" value={dashboardId} />
      <DashboardFields
        idPrefix="dashboard-details"
        values={values}
        fieldErrors={fieldErrors}
        onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
      />
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : "Save details"}
        </button>
        <DetailsError message={formError} />
        {state.status === "saved" ? (
          <p role="status" className="text-sm text-green-700">
            Details saved.
          </p>
        ) : null}
      </div>
    </form>
  );
}

/** Published switch and one on/off switch per widget, saved together. */
export function DashboardSettingsForm({
  dashboardId,
  initialValues,
}: {
  dashboardId: string;
  initialValues: DashboardSettingsValues;
}) {
  const [state, action, pending] = useActionState(
    updateDashboardSettingsAction,
    initialDashboardSettingsState,
  );
  const [values, setValues] = useState<DashboardSettingsValues>(initialValues);

  useEffect(() => {
    if (state.status === "error" || state.status === "saved") setValues(state.values);
  }, [state]);

  const error = state.status === "error" ? state.message : null;

  function setWidget(key: string, checked: boolean) {
    setValues((current) => ({
      ...current,
      enabledWidgets: checked
        ? WIDGET_DEFINITIONS.map((widget) => widget.key).filter(
            (widgetKey) => widgetKey === key || current.enabledWidgets.includes(widgetKey),
          )
        : current.enabledWidgets.filter((widgetKey) => widgetKey !== key),
    }));
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={dashboardId} />
      <label className="flex items-center gap-3 text-sm font-medium text-gray-800">
        <input
          type="checkbox"
          name="published"
          checked={values.published}
          onChange={(event) => setValues((current) => ({ ...current, published: event.target.checked }))}
          className="h-4 w-4 rounded border-gray-300"
        />
        Published
      </label>
      <p className="text-xs text-gray-500">
        Unpublished dashboards show &ldquo;not available&rdquo; to viewers.
      </p>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-gray-800">Widgets</legend>
        {WIDGET_DEFINITIONS.map((widget) => (
          <label key={widget.key} className="flex items-center gap-3 text-sm text-gray-800">
            <input
              type="checkbox"
              name="widgets"
              value={widget.key}
              checked={values.enabledWidgets.includes(widget.key)}
              onChange={(event) => setWidget(widget.key, event.target.checked)}
              className="h-4 w-4 rounded border-gray-300"
            />
            {widget.label}
          </label>
        ))}
      </fieldset>

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : "Save settings"}
        </button>
        <DetailsError message={error} />
        {state.status === "saved" ? (
          <p role="status" className="text-sm text-green-700">
            Settings saved.
          </p>
        ) : null}
      </div>
    </form>
  );
}

/** Delete button that asks for confirmation inline before submitting, then redirects to the list. */
export function DeleteDashboardControl({
  dashboardId,
  dashboardName,
}: {
  dashboardId: string;
  dashboardName: string;
}) {
  const [state, action, pending] = useActionState(deleteDashboardAction, initialDeleteDashboardState);
  const [confirming, setConfirming] = useState(false);
  const error = state.status === "error" ? state.message : null;

  useEffect(() => {
    if (state.status === "error") setConfirming(false);
  }, [state]);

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
      <input type="hidden" name="id" value={dashboardId} />
      <p className="text-sm text-gray-700">
        Delete {dashboardName}? This removes the dashboard and all of its data.
      </p>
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
