// Messages shared by weekly data entry logic (server) and its form (client). Kept free of server
// imports so client forms do not pull the database module into the browser bundle.

/** Field error when an hours field is not a non-negative number. */
export const INVALID_HOURS_MESSAGE = "Enter a number of hours, 0 or more, or leave this blank.";

/** Error when the week being saved is not a Monday in YYYY-MM-DD form. */
export const INVALID_WEEK_MESSAGE = "Choose a valid week (Monday to Sunday).";

/** Error when the dashboard whose weekly data is being saved no longer exists. */
export const WEEKLY_DASHBOARD_NOT_FOUND_MESSAGE = "That dashboard no longer exists.";
