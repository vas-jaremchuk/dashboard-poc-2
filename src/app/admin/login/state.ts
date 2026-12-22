// State shapes shared by the login server actions and the client forms.
export type RequestSignInState =
  | { status: "idle" }
  | { status: "error"; email: string; fieldError: string }
  | { status: "sent"; email: string };

export type VerifyCodeState = { status: "idle" } | { status: "error"; message: string };

export const initialRequestSignInState: RequestSignInState = { status: "idle" };
export const initialVerifyCodeState: VerifyCodeState = { status: "idle" };
