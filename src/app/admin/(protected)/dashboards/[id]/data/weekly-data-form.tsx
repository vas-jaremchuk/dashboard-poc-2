"use client";

import { useActionState, useEffect, useState } from "react";
import { saveWeeklyDataAction } from "./actions";
import { initialWeeklyDataFormState, type WeeklyDataFieldErrors, type WeeklyDataFormValues } from "./state";

const inputClass =
  "mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-gray-500 focus:outline-none";
const labelClass = "block text-sm font-medium text-gray-800";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50";
const legendClass = "text-base font-medium text-gray-900";

type FormField = keyof WeeklyDataFormValues;

const WEEK_FIELDS = [
  { field: "hoursDevelopment", label: "Development hours" },
  { field: "hoursStrategyDesign", label: "Strategy & Design hours" },
  { field: "hoursTotal", label: "Total hours" },
] as const satisfies ReadonlyArray<{ field: FormField; label: string }>;

const MONTH_FIELDS = [
  { field: "monthDevelopment", label: "Development hours" },
  { field: "monthStrategyDesign", label: "Strategy & Design hours" },
  { field: "monthTotal", label: "Total hours" },
] as const satisfies ReadonlyArray<{ field: FormField; label: string }>;

const QUARTER_FIELDS = [
  { field: "quarterDevelopment", label: "Development hours" },
  { field: "quarterStrategyDesign", label: "Strategy & Design hours" },
  { field: "quarterTotal", label: "Total hours" },
] as const satisfies ReadonlyArray<{ field: FormField; label: string }>;

const RETAINER_FIELDS = [
  { field: "retainerPurchased", label: "Hours purchased" },
  { field: "additionalApproved", label: "Additional approved hours" },
  { field: "available", label: "Available hours" },
  { field: "used", label: "Used hours" },
  { field: "remaining", label: "Remaining hours", allowNegative: true },
] as const satisfies ReadonlyArray<{ field: FormField; label: string; allowNegative?: boolean }>;

const STATUS_FIELD_LABELS = {
  statusCompleted: "Completed",
  statusInProgress: "In progress",
  statusPlanned: "Planned",
} as const;

function FieldError({ id, label, message }: { id: string; label?: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-red-700">
      {label ? `${label}: ` : ""}
      {message}
    </p>
  );
}

function NumberField({
  field,
  label,
  value,
  onChange,
  error,
  helpId,
  min,
  max,
}: {
  field: FormField;
  label: string;
  value: string;
  onChange: (field: FormField, value: string) => void;
  error: string | undefined;
  helpId: string;
  min?: string;
  max?: string;
}) {
  const id = `weekly-${field}`;
  const errorId = `weekly-${field}-error`;
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        name={field}
        type="number"
        min={min}
        max={max}
        step="any"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(field, event.target.value)}
        className={inputClass}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : helpId}
      />
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function HoursFields({
  fields,
  values,
  errors,
  onChange,
  helpId,
  min,
  max,
}: {
  fields: ReadonlyArray<{ field: FormField; label: string; allowNegative?: boolean }>;
  values: WeeklyDataFormValues;
  errors: WeeklyDataFieldErrors;
  onChange: (field: FormField, value: string) => void;
  helpId: string;
  min?: string;
  max?: string;
}) {
  return (
    <div className="mt-3 grid max-w-3xl grid-cols-3 gap-4">
      {fields.map(({ field, label, allowNegative }) => (
        <NumberField
          key={field}
          field={field}
          label={label}
          value={values[field]}
          onChange={onChange}
          error={errors[field]}
          helpId={helpId}
          min={allowNegative ? undefined : min}
          max={max}
        />
      ))}
    </div>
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
          message={fieldErrors[field as FormField]}
        />
      ))}
    </>
  );
}

/** One form with the Hours and Status Updates sections for a dashboard week. */
export function WeeklyDataForm({
  dashboardId,
  week,
  monthLabel,
  quarterLabel,
  initialValues,
}: {
  dashboardId: string;
  week: string;
  monthLabel: string;
  quarterLabel: string;
  initialValues: WeeklyDataFormValues;
}) {
  const [state, action, pending] = useActionState(saveWeeklyDataAction, initialWeeklyDataFormState);
  const [values, setValues] = useState<WeeklyDataFormValues>(initialValues);

  useEffect(() => {
    if (state.status === "error" || state.status === "saved") setValues(state.values);
  }, [state]);

  const fieldErrors: WeeklyDataFieldErrors = state.status === "error" ? state.fieldErrors : {};
  const formError = state.status === "error" ? state.formError : null;

  function setField(field: FormField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  return (
    <form action={action} className="space-y-8" noValidate>
      <input type="hidden" name="id" value={dashboardId} readOnly />
      <input type="hidden" name="week" value={week} readOnly />

      <section className="rounded border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-medium text-gray-900">Hours</h2>
        <p id="weekly-hours-help" className="mt-1 text-xs text-gray-500">
          Optional. Leave a field blank for no data; blank is not stored as 0. Total hours must equal
          Development hours plus Strategy &amp; Design hours.
        </p>

        <fieldset className="mt-5">
          <legend className={legendClass}>Week</legend>
          <HoursFields
            fields={WEEK_FIELDS}
            values={values}
            errors={fieldErrors}
            onChange={setField}
            helpId="weekly-hours-help"
            min="0"
          />
        </fieldset>

        <fieldset className="mt-6 border-t border-gray-200 pt-4">
          <legend className={legendClass}>Month · {monthLabel}</legend>
          <p id="weekly-month-help" className="mt-1 text-xs text-gray-500">
            Saved for the month that the chosen week&apos;s Monday falls in.
          </p>
          <HoursFields
            fields={MONTH_FIELDS}
            values={values}
            errors={fieldErrors}
            onChange={setField}
            helpId="weekly-month-help"
            min="0"
            max="99999.99"
          />
        </fieldset>

        <fieldset className="mt-6 border-t border-gray-200 pt-4">
          <legend className={legendClass}>Quarter · {quarterLabel}</legend>
          <p id="weekly-quarter-help" className="mt-1 text-xs text-gray-500">
            Saved for the quarter that the chosen week&apos;s Monday falls in.
          </p>
          <HoursFields
            fields={QUARTER_FIELDS}
            values={values}
            errors={fieldErrors}
            onChange={setField}
            helpId="weekly-quarter-help"
            min="0"
            max="99999.99"
          />
        </fieldset>

        <fieldset className="mt-6 border-t border-gray-200 pt-4">
          <legend className={legendClass}>Retainer for {monthLabel}</legend>
          <p id="weekly-retainer-help" className="mt-1 text-xs text-gray-500">
            Saved for the month that the chosen week&apos;s Monday falls in. Leave a field blank for no data,
            not 0. Remaining can be negative.
          </p>
          <HoursFields
            fields={RETAINER_FIELDS}
            values={values}
            errors={fieldErrors}
            onChange={setField}
            helpId="weekly-retainer-help"
            min="0"
            max="99999.99"
          />
        </fieldset>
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
