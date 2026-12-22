// Messages shared by dashboard management logic (server) and its forms (client). Kept free of
// server imports so client forms do not pull the database module into the browser bundle.

/** Field error when the dashboard name is missing. */
export const DASHBOARD_NAME_REQUIRED_MESSAGE = "Enter a dashboard name.";

/** Field error when the client name is missing. */
export const CLIENT_NAME_REQUIRED_MESSAGE = "Enter a client name.";

/** Field error when name or client name is longer than the column limit allows. */
export const DASHBOARD_TEXT_TOO_LONG_MESSAGE = "Use 200 characters or fewer.";

/** Field error when the URL slug is missing or contains anything but lowercase letters, digits and hyphens. */
export const INVALID_SLUG_MESSAGE =
  "Enter a URL slug using lowercase letters, numbers and single hyphens, for example organogenesis.";

/** Field error when another dashboard already uses the slug. */
export const SLUG_TAKEN_MESSAGE = "That URL slug is already in use.";

/** Field error when an allowed viewer domain is malformed. */
export const INVALID_ALLOWED_DOMAIN_MESSAGE =
  "Enter valid email domains, one per line or separated by commas, for example organogenesis.com.";

/** Field error when a dashboard's own domain is malformed. */
export const INVALID_DASHBOARD_DOMAIN_MESSAGE =
  "Enter valid domains, one per line or separated by commas, for example reports.organogenesis.com.";

/** Field error when another dashboard already uses one of the dashboard's own domains. */
export const DOMAIN_TAKEN_MESSAGE = "Each domain can belong to only one dashboard.";

/** Field error when the optional logo URL is not an http or https URL. */
export const INVALID_LOGO_URL_MESSAGE = "Enter a valid http or https URL, or leave this blank.";

/** Error when the dashboard being edited or deleted no longer exists. */
export const DASHBOARD_NOT_FOUND_MESSAGE = "That dashboard no longer exists.";

/** Error when the publish/widget settings submitted are not valid widget keys. */
export const INVALID_DASHBOARD_SETTINGS_MESSAGE =
  "Choose Published or Unpublished, and only the four widgets.";

/** Public message for a missing or unpublished dashboard. Contains the required "not available" wording. */
export const DASHBOARD_NOT_AVAILABLE_MESSAGE = "This dashboard is not available.";

/** Shown on a published dashboard when the admin has switched every widget off. */
export const NO_VISIBLE_WIDGETS_MESSAGE = "No widgets are switched on for this dashboard.";

/** Placeholder shown in each switched-on public widget until RD-11 to RD-14 build its content. */
export const WIDGET_PLACEHOLDER_MESSAGE = "This widget will show data here soon.";

/** Label of the banner shown when a signed-in admin opens a dashboard (docs/tickets.md, RD-07). */
export const PREVIEW_BANNER_LABEL = "Preview";

/** Preview banner note for a published dashboard: the admin sees what viewers see. */
export const PREVIEW_PUBLISHED_MESSAGE =
  "You are signed in as an admin. This is how viewers see this dashboard.";

/** Preview banner note for an unpublished dashboard, which viewers cannot open yet. */
export const PREVIEW_UNPUBLISHED_MESSAGE =
  "You are signed in as an admin. This dashboard is unpublished, so viewers cannot open it yet.";
