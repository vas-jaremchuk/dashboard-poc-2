// Messages shared by weekly data entry logic (server) and its form (client). Kept free of server
// imports so client forms do not pull the database module into the browser bundle.

/** Field error when a weekly hours field is not a non-negative number. */
export const INVALID_HOURS_MESSAGE = "Enter a number of hours, 0 or more, or leave this blank.";

/** Field error when a month, quarter or retainer hours field does not fit numeric(7, 2). */
export const INVALID_DB_HOURS_MESSAGE =
  "Enter a number of hours from 0 to 99999.99 with at most 2 decimal places, or leave this blank.";

/** Field error when the remaining retainer hours field is outside numeric(7, 2). */
export const INVALID_REMAINING_HOURS_MESSAGE =
  "Enter a number of hours from -99999.99 to 99999.99 with at most 2 decimal places, or leave this blank.";

/** Field error shown next to Total when it does not equal Development plus Strategy & Design. */
export const HOURS_TOTAL_MISMATCH_MESSAGE =
  "Total hours must equal Development hours plus Strategy & Design hours.";

/** Error when the week being saved is not a Monday in YYYY-MM-DD form. */
export const INVALID_WEEK_MESSAGE = "Choose a valid week (Monday to Sunday).";

/** Error when the dashboard whose weekly data is being saved no longer exists. */
export const WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE = "That dashboard no longer exists.";
