// State shapes shared by the lists page server actions and client forms. Kept free of server
// imports so the client forms can import this module safely.
export type ReleaseFormValues = {
  website: string;
  releaseDate: string;
  description: string;
};

export type AddReleaseFormState =
  | { status: "idle" }
  | {
      status: "error";
      values: ReleaseFormValues;
      fieldErrors: Partial<Record<keyof ReleaseFormValues, string>>;
      formError: string | null;
    }
  | { status: "success" };

export type EditReleaseFormState =
  | { status: "idle" }
  | {
      status: "error";
      releaseId: string;
      values: ReleaseFormValues;
      fieldErrors: Partial<Record<keyof ReleaseFormValues, string>>;
      formError: string | null;
    }
  | { status: "success"; releaseId: string };

export type DeleteReleaseFormState =
  { status: "idle" } | { status: "error"; message: string } | { status: "success" };

export const initialAddReleaseState: AddReleaseFormState = { status: "idle" };
export const initialEditReleaseState: EditReleaseFormState = { status: "idle" };
export const initialDeleteReleaseState: DeleteReleaseFormState = { status: "idle" };

export type ReportLinkFormValues = {
  title: string;
  url: string;
  reportDate: string;
};

export type AddReportLinkFormState =
  | { status: "idle" }
  | {
      status: "error";
      values: ReportLinkFormValues;
      fieldErrors: Partial<Record<keyof ReportLinkFormValues, string>>;
      formError: string | null;
    }
  | { status: "success" };

export type EditReportLinkFormState =
  | { status: "idle" }
  | {
      status: "error";
      linkId: string;
      values: ReportLinkFormValues;
      fieldErrors: Partial<Record<keyof ReportLinkFormValues, string>>;
      formError: string | null;
    }
  | { status: "success"; linkId: string };

export type DeleteReportLinkFormState =
  { status: "idle" } | { status: "error"; message: string } | { status: "success" };

export const initialAddReportLinkState: AddReportLinkFormState = { status: "idle" };
export const initialEditReportLinkState: EditReportLinkFormState = { status: "idle" };
export const initialDeleteReportLinkState: DeleteReportLinkFormState = { status: "idle" };
