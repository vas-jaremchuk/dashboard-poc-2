// State shapes shared by the viewer access server actions and the client forms.
export type ViewerRequestState =
  | { status: "idle" }
  | { status: "error"; email: string; fieldError: string }
  | { status: "sent"; email: string };

export type ViewerVerifyState =
  { status: "idle" } | { status: "error"; field: "email" | "code"; message: string };

export const initialViewerRequestState: ViewerRequestState = { status: "idle" };
export const initialViewerVerifyState: ViewerVerifyState = { status: "idle" };
