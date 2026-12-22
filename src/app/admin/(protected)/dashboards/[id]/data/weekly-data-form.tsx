"use client";

import { useActionState } from "react";
import { saveWeeklyDataAction } from "./actions";
import { initialWeeklyDataFormState, type WeeklyDataFieldErrors, type WeeklyDataFormValues } from "./state";

const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";

const HOURS_FIELD_LABELS = {
  hoursDevelopment: "Development hours",
  hoursStrategyDesign: "Strategy & Design hours",
  hoursTotal: "Total hours",
} as const;

const STATUS_FIELD_LABELS = {
  statusCompleted: "Completed",
  statusInProgress: "In progress",
  statusPlanned: "Planned",
} as const;

function FieldError({ id, label, message }: { id: string; label: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-red-700">
      {label}: {message}
    </p>
  );
}

function SectionFieldErrors({
  labels,
  fieldErrors,
}: {
  labels: Record<string, string>;
  fieldErrors: WeeklyDataFieldErrors;
}) {
  return (
    <>
      {Object.entries(labels).map(([field, label]) => (
        <FieldError
          key={field}
          id={`weekly-${field}-error`}
          label={label}
          message={fieldErrors[field as keyof WeeklyDataFieldErrors]}
        />
      ))}
    </>
  );
}

/** One form with the Hours and Status Updates sections for a dashboard week. */
export function WeeklyDataForm({
  dashboardId,
  week,
  initialValues,
}: {
  dashboardId: string;
  week: string;
  initialValues: WeeklyDataFormValues;
}) {
  const [state, action, pending] = useActionState(saveWeeklyDataAction, initialWeeklyDataFormState);
  const values = state.status === "idle" ? initialValues : state.values;
  const fieldErrors: WeeklyDataFieldErrors = state.status === "error" ? state.fieldErrors : {};
  const formError = state.status === "error" ? state.formError : null;

  return (
    <form action={action} className="space-y-8" noValidate>
      <input type="hidden" name="id" value={dashboardId} readOnly />
      <input type="hidden" name="week" value={week} readOnly />

      <section className="rounded border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-medium text-gray-900">Hours</h2>
        <p className="mt-1 text-sm text-gray-600">The Hours fields for this week are added in RD-10.</p>
        <input type="hidden" name="hoursDevelopment" value={values.hoursDevelopment} readOnly />
        <input type="hidden" name="hoursStrategyDesign" value={values.hoursStrategyDesign} readOnly />
        <input type="hidden" name="hoursTotal" value={values.hoursTotal} readOnly />
        <SectionFieldErrors labels={HOURS_FIELD_LABELS} fieldErrors={fieldErrors} />
      </section>

      <section className="rounded border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-medium text-gray-900">Status Updates</h2>
        <p className="mt-1 text-sm text-gray-600">
          The Status Updates fields for this week are added in RD-12.
        </p>
        <input type="hidden" name="statusCompleted" value={values.statusCompleted} readOnly />
        <input type="hidden" name="statusInProgress" value={values.statusInProgress} readOnly />
        <input type="hidden" name="statusPlanned" value={values.statusPlanned} readOnly />
        <SectionFieldErrors labels={STATUS_FIELD_LABELS} fieldErrors={fieldErrors} />
      </section>

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : "Save"}
        </button>
        {formError ? (
          <p role="alert" className="text-sm text-red-700">
            {formError}
          </p>
        ) : null}
        {state.status === "saved" ? (
          <p role="status" className="text-sm text-green-700">
            Saved.
          </p>
        ) : null}
      </div>
    </form>
  );
}
