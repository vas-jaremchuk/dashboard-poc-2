// Messages shared by the admin sign-in and admin user management logic (server) and their forms
// (client). Kept free of server imports so client components can render them without pulling the
// database or email modules into the browser bundle.

/** Shown after any email is submitted, whether or not that address has access. */
export const SIGN_IN_SENT_MESSAGE = "If this email has access, we've sent a code and a magic link.";

/** Field error for an address that is not a valid email. */
export const INVALID_EMAIL_MESSAGE = "Enter a valid email address.";

/** Shown for a wrong, expired or already used code. Never says whether the address has access. */
export const INVALID_CODE_MESSAGE = "That code is not valid. It may have expired or already been used.";

/** Shown for a wrong, expired or already used magic link. Never says whether the address has access. */
export const INVALID_LINK_MESSAGE = "That link is not valid. It may have expired or already been used.";

/** Query value on /admin/login that shows the magic-link refusal message. */
export const SIGN_IN_LINK_ERROR_PARAM = "link";

/** Prompt shown on a published dashboard before a viewer has a session for it. */
export const VIEWER_SIGN_IN_PROMPT =
  "Enter your email to view this dashboard. We will send you a 6-digit code and a magic link.";

/** Heading on the viewer code-entry page. */
export const VIEWER_CODE_HEADING = "Enter your access code";

/** Field error when adding an address outside ADMIN_EMAIL_DOMAINS. */
export const ADMIN_DOMAIN_MESSAGE = "Enter an email address on an admin domain.";

/** Field error when adding an address that is already an admin or a superuser. */
export const ALREADY_ADMIN_MESSAGE = "That email is already an admin.";

/** Delete refusal shown when an admin tries to delete their own account. */
export const SELF_DELETE_MESSAGE = "You can't delete your own admin account.";

/** Delete refusal shown when trying to delete the last row in the users table. */
export const LAST_ADMIN_DELETE_MESSAGE = "The last admin can't be deleted.";

/** Delete refusal for a superuser address, which is managed by SUPERUSER_EMAILS. */
export const SUPERUSER_DELETE_MESSAGE = "Superusers can't be deleted.";

/** Delete error when the target admin no longer exists in the users table. */
export const USER_NOT_FOUND_MESSAGE = "That admin no longer exists.";
