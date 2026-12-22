// The four dashboard widgets in their fixed order (docs/spec.md, "Widgets" and "Admin area >
// Widgets"). No server imports here, so admin client components and public pages can both use it.

export const WIDGET_KEYS = ["hours", "status", "releases", "reports"] as const;

export type WidgetKey = (typeof WIDGET_KEYS)[number];

export interface WidgetDefinition {
  key: WidgetKey;
  /** Full widget name for the admin area (docs/spec.md, "Admin area > Widgets"). */
  label: string;
  /** Short public dashboard tab label (docs/spec.md, "Widgets"). */
  tabLabel: string;
  /** Public dashboard section heading (factory/design/expected). */
  heading: string;
}

export const WIDGET_DEFINITIONS: readonly WidgetDefinition[] = [
  {
    key: "hours",
    label: "Hours & Retainer",
    tabLabel: "Hours",
    heading: "Hours & Retainer Overview",
  },
  {
    key: "status",
    label: "Status Updates",
    tabLabel: "Status",
    heading: "Status Updates & Planned Work",
  },
  { key: "releases", label: "Releases", tabLabel: "Releases", heading: "Releases" },
  {
    key: "reports",
    label: "Reports & Documentation",
    tabLabel: "Reports",
    heading: "Reports & Documentation",
  },
];

export function isWidgetKey(value: string): value is WidgetKey {
  return (WIDGET_KEYS as readonly string[]).includes(value);
}

/** Returns the known widget keys in the fixed order, dropping duplicates and unknown keys. */
export function canonicalWidgets(values: readonly string[]): WidgetKey[] {
  const enabled = new Set(values);
  return WIDGET_KEYS.filter((key) => enabled.has(key));
}

/** The widgets a viewer sees: switched-on ones, always in the fixed order. */
export function visibleWidgets(enabled: readonly string[]): WidgetDefinition[] {
  const visible = new Set(canonicalWidgets(enabled));
  return WIDGET_DEFINITIONS.filter((widget) => visible.has(widget.key)).map((widget) => ({
    ...widget,
  }));
}
