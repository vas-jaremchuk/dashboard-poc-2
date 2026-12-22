// The four dashboard widgets in their fixed order (docs/spec.md, "Widgets" and "Admin area >
// Widgets"). No server imports here, so admin client components and public pages can both use it.

export const WIDGET_KEYS = ["hours", "status", "releases", "reports"] as const;

export type WidgetKey = (typeof WIDGET_KEYS)[number];

export interface WidgetDefinition {
  key: WidgetKey;
  label: string;
}

export const WIDGET_DEFINITIONS: readonly WidgetDefinition[] = [
  { key: "hours", label: "Hours & Retainer" },
  { key: "status", label: "Status Updates" },
  { key: "releases", label: "Releases" },
  { key: "reports", label: "Reports & Documentation" },
];

const WIDGET_LABELS: Record<WidgetKey, string> = {
  hours: "Hours & Retainer",
  status: "Status Updates",
  releases: "Releases",
  reports: "Reports & Documentation",
};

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
  return canonicalWidgets(enabled).map((key) => ({ key, label: WIDGET_LABELS[key] }));
}
