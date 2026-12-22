// State shapes shared by the dashboard server actions and client forms. Kept free of server
// imports so the forms can import this module safely.
import type { DashboardFieldErrors } from "@/lib/dashboards";
import type { WidgetKey } from "@/lib/widgets";

export interface DashboardFormValues {
  name: string;
  clientName: string;
  slug: string;
  domains: string;
  allowedDomains: string;
  logoUrl: string;
}

export const emptyDashboardFormValues: DashboardFormValues = {
  name: "",
  clientName: "",
  slug: "",
  domains: "",
  allowedDomains: "",
  logoUrl: "",
};

export interface DashboardSettingsValues {
  published: boolean;
  enabledWidgets: WidgetKey[];
}

export type CreateDashboardFormState =
  | { status: "idle" }
  | {
      status: "error";
      values: DashboardFormValues;
      fieldErrors: DashboardFieldErrors;
      formError: string | null;
    };

export type DashboardDetailsFormState =
  | { status: "idle" }
  | {
      status: "error";
      values: DashboardFormValues;
      fieldErrors: DashboardFieldErrors;
      formError: string | null;
    }
  | { status: "saved"; values: DashboardFormValues };

export type DashboardSettingsFormState =
  | { status: "idle" }
  | { status: "error"; values: DashboardSettingsValues; message: string }
  | { status: "saved"; values: DashboardSettingsValues };

export type DeleteDashboardFormState = { status: "idle" } | { status: "error"; message: string };

export const initialCreateDashboardState: CreateDashboardFormState = { status: "idle" };
export const initialDashboardDetailsState: DashboardDetailsFormState = { status: "idle" };
export const initialDashboardSettingsState: DashboardSettingsFormState = { status: "idle" };
export const initialDeleteDashboardState: DeleteDashboardFormState = { status: "idle" };
