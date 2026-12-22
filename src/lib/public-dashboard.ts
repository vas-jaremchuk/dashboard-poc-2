// Public dashboard access rules (docs/spec.md, "Roles and access > Viewers"): a signed-in admin can
// preview any existing dashboard (published or not), including unpublished ones, without a viewer
// code. Until RD-08 adds viewer sessions, everyone else gets no dashboard content. Pure functions
// only, so the access matrix can be unit-tested.
import { visibleWidgets, type WidgetDefinition } from "@/lib/widgets";

/** The dashboard fields the public page needs; a full dashboard record fits this shape. */
export interface PublicDashboardSummary {
  id: string;
  slug: string;
  name: string;
  clientName: string;
  logoUrl: string | null;
  published: boolean;
  enabledWidgets: readonly string[];
}

export interface PublicDashboardRequest {
  /** Email of the signed-in admin, when the request carries a valid admin session. */
  adminEmail?: string | null;
}

export type PublicDashboardView =
  | { kind: "not-available" }
  | { kind: "preview"; dashboard: PublicDashboardSummary; widgets: WidgetDefinition[] };

/**
 * Decides what /d/[slug] may show in RD-07: an admin preview for any existing dashboard (published
 * or not), and "not available" for an unknown dashboard or any request without an admin session.
 * The widgets are always only the switched-on ones, in the fixed order. RD-08 extends this with
 * viewer sessions and the email form for published dashboards.
 */
export function resolvePublicDashboardView(
  dashboard: PublicDashboardSummary | null,
  request: PublicDashboardRequest = {},
): PublicDashboardView {
  if (!dashboard) return { kind: "not-available" };
  if (!request.adminEmail?.trim()) return { kind: "not-available" };

  return {
    kind: "preview",
    dashboard,
    widgets: visibleWidgets(dashboard.enabledWidgets),
  };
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
