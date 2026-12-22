// State shapes shared by the /admin/users server actions and the client forms.
export type AddAdminUserFormState =
  | { status: "idle" }
  | { status: "error"; email: string; fieldError: string }
  | { status: "success"; email: string };

export type DeleteAdminUserFormState =
  { status: "idle" } | { status: "error"; message: string } | { status: "success" };

export const initialAddAdminUserState: AddAdminUserFormState = { status: "idle" };
export const initialDeleteAdminUserState: DeleteAdminUserFormState = { status: "idle" };
