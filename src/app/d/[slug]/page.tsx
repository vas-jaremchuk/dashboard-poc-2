import {
  DASHBOARD_NOT_AVAILABLE_MESSAGE,
  NO_VISIBLE_WIDGETS_MESSAGE,
  PREVIEW_BANNER_LABEL,
  PREVIEW_PUBLISHED_MESSAGE,
  PREVIEW_UNPUBLISHED_MESSAGE,
} from "@/lib/dashboard-messages";
import { getDashboardBySlug } from "@/lib/dashboards";
import { getAdminSession } from "@/lib/session";
import { visibleWidgets } from "@/lib/widgets";

// Rendered per request so builds work without DATABASE_URL and publishing changes show immediately.
export const dynamic = "force-dynamic";

// Minimal RD-05 published gate. RD-07 replaces this with the designed public dashboard and tabs;
// RD-08 adds viewer sessions. Every request re-reads the dashboard and checks `published`.
export default async function PublicDashboardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [dashboard, adminSession] = await Promise.all([getDashboardBySlug(slug), getAdminSession()]);

  if (!dashboard || (!dashboard.published && !adminSession)) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl font-semibold text-gray-900">Dashboard not available</h1>
        <p className="mt-2 text-gray-600">{DASHBOARD_NOT_AVAILABLE_MESSAGE}</p>
      </main>
    );
  }

  const widgets = visibleWidgets(dashboard.enabledWidgets);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      {adminSession ? (
        <div className="mb-6 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">{PREVIEW_BANNER_LABEL}</p>
          <p className="mt-1">
            {dashboard.published ? PREVIEW_PUBLISHED_MESSAGE : PREVIEW_UNPUBLISHED_MESSAGE}
          </p>
        </div>
      ) : null}

      <header className="flex items-center gap-4 border-b border-gray-200 pb-6">
        {dashboard.logoUrl ? (
          // biome-ignore lint/performance/noImgElement: logo URLs point at arbitrary admin-entered hosts, so next/image optimisation cannot be configured per host.
          <img
            src={dashboard.logoUrl}
            alt={`${dashboard.name} logo`}
            className="h-12 w-auto max-w-48 object-contain"
          />
        ) : null}
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{dashboard.name}</h1>
          <p className="mt-1 text-gray-600">{dashboard.clientName}</p>
        </div>
      </header>

      {widgets.length === 0 ? (
        <p className="mt-8 text-sm text-gray-600">{NO_VISIBLE_WIDGETS_MESSAGE}</p>
      ) : (
        <ul className="mt-8 space-y-2 text-gray-900">
          {widgets.map((widget) => (
            <li key={widget.key}>{widget.label}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
