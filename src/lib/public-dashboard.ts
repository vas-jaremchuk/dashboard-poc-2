// Public dashboard access rules (docs/spec.md, "Roles and access > Viewers"): a viewer sees a
// published dashboard only with a viewer session for that dashboard whose email domain is still on
// its allowed list; without one the page asks for an email. A signed-in admin sees any existing
// dashboard as a preview. The viewer's access is rechecked here on every request, so unpublishing a
// dashboard or removing a domain blocks the next request even with a valid cookie. Pure functions
// only, so the access matrix can be unit-tested.
import { isAllowedViewerEmail } from "@/lib/viewer-auth";
import { visibleWidgets, type WidgetDefinition } from "@/lib/widgets";

/** The dashboard fields the public page needs; a full dashboard record fits this shape. */
export interface PublicDashboardSummary {
  id: string;
  slug: string;
  name: string;
  clientName: string;
  logoUrl: string | null;
  published: boolean;
  allowedDomains: readonly string[];
  enabledWidgets: readonly string[];
}

export interface PublicDashboardRequest {
  /** Email of the signed-in admin, when the request carries a valid admin session. */
  adminEmail?: string | null;
  /** Dashboard ID carried by a valid viewer session, when there is one. */
  viewerDashboardId?: string | null;
  /** Email carried by a valid viewer session, when there is one; its domain is rechecked. */
  viewerEmail?: string | null;
}

export type PublicDashboardView =
  | { kind: "not-available" }
  | { kind: "email-form"; dashboard: PublicDashboardSummary }
  | { kind: "viewer"; dashboard: PublicDashboardSummary; widgets: WidgetDefinition[] }
  | { kind: "preview"; dashboard: PublicDashboardSummary; widgets: WidgetDefinition[] };

/**
 * Decides what /d/[slug] may show: an admin preview for any existing dashboard (published or not),
 * a viewer view for a published dashboard when the viewer session belongs to it and the email's
 * domain is still allowed, the email form for a published dashboard without a matching session, and
 * "not available" for an unknown or unpublished one. Widgets are only the switched-on ones, in order.
 */
export function resolvePublicDashboardView(
  dashboard: PublicDashboardSummary | null,
  request: PublicDashboardRequest = {},
): PublicDashboardView {
  if (!dashboard) return { kind: "not-available" };

  if (request.adminEmail?.trim()) {
    return {
      kind: "preview",
      dashboard,
      widgets: visibleWidgets(dashboard.enabledWidgets),
    };
  }
  if (!dashboard.published) return { kind: "not-available" };

  if (
    request.viewerDashboardId &&
    request.viewerDashboardId === dashboard.id &&
    request.viewerEmail &&
    isAllowedViewerEmail(request.viewerEmail, dashboard.allowedDomains)
  ) {
    return {
      kind: "viewer",
      dashboard,
      widgets: visibleWidgets(dashboard.enabledWidgets),
    };
  }

  return { kind: "email-form", dashboard };
}

/**
 * The widget whose tab opens: the requested one when it is switched on, otherwise the first
 * switched-on widget. Returns null when every widget is switched off.
 */
export function resolveSelectedWidget(
  widgets: readonly WidgetDefinition[],
  requestedKey: string | readonly string[] | null | undefined,
): WidgetDefinition | null {
  if (widgets.length === 0) return null;
  if (typeof requestedKey === "string") {
    const match = widgets.find((widget) => widget.key === requestedKey);
    if (match) return match;
  }
  return widgets[0] ?? null;
}
