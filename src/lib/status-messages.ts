// Labels for Status Updates (admin field errors and public widget). No server imports.

/** Field error when a status line contains a link that is not http or https. */
export const INVALID_STATUS_LINK_MESSAGE =
  "Use links like [title](https://example.com) with an http or https URL.";

/** Field error when an existing status update would be saved with all three fields empty. */
export const STATUS_REQUIRED_MESSAGE = "Enter at least one item in Completed, In progress or Planned.";

export const STATUS_NO_DATA_MESSAGE = "No status updates yet.";
export const STATUS_NO_UPDATE_MESSAGE = "No update for this week.";
export const STATUS_NO_UPDATES_MESSAGE = "No updates";

export const STATUS_LABEL_COMPLETED = "Completed";
export const STATUS_LABEL_IN_PROGRESS = "In progress";
export const STATUS_LABEL_PLANNED = "Planned";

export const STATUS_WEEK_LABEL = "Week";
