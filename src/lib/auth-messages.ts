// Messages shared by the admin sign-in logic (server) and login forms (client). Kept free of server
// imports so client components can render them without pulling the database or email modules into
// the browser bundle.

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
