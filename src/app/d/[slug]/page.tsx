import { headers } from "next/headers";
import {
  DASHBOARD_NOT_AVAILABLE_MESSAGE,
  NO_VISIBLE_WIDGETS_MESSAGE,
  PREVIEW_BANNER_LABEL,
  PREVIEW_PUBLISHED_MESSAGE,
  PREVIEW_UNPUBLISHED_MESSAGE,
} from "@/lib/dashboard-messages";
import { getDashboardBySlug } from "@/lib/dashboards";
import { easternDateOnly } from "@/lib/eastern-date";
import { getHoursData } from "@/lib/hours-data";
import { resolvePublicDashboardView, resolveSelectedWidget } from "@/lib/public-dashboard";
import { listReleasesForDashboard, partitionReleases } from "@/lib/releases";
import { listReportLinksForDashboard } from "@/lib/report-links";
import { getAdminSession, getViewerSession } from "@/lib/session";
import { getStatusData } from "@/lib/status-data";
import { viewerDashboardPath } from "@/lib/viewer-auth";
import { ViewerEmailForm } from "./viewer-access";
import { DashboardIdentity, PublicWidget, WidgetTabs } from "./widgets";

// Rendered per request so builds work without DATABASE_URL and publishing changes show immediately.
export const dynamic = "force-dynamic";

export default async function PublicDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ widget?: string | string[] }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const [dashboard, adminSession, viewerSession] = await Promise.all([
    getDashboardBySlug(slug),
    getAdminSession(),
    getViewerSession(),
  ]);
  const view = resolvePublicDashboardView(dashboard, {
    adminEmail: adminSession?.email ?? null,
    viewerDashboardId: viewerSession?.dashboardId ?? null,
    viewerEmail: viewerSession?.email ?? null,
  });

  if (view.kind === "not-available") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-page px-6 text-center font-sans text-ink antialiased">
        <h1 className="text-2xl font-semibold">Dashboard not available</h1>
        <p className="mt-2 text-muted">{DASHBOARD_NOT_AVAILABLE_MESSAGE}</p>
      </main>
    );
  }

  if (view.kind === "email-form") {
    return (
      <main className="min-h-screen bg-page px-6 py-10 font-sans text-ink antialiased">
        <div className="mx-auto max-w-[1024px]">
          <div className="rounded-[20px] border border-line bg-card px-8 pt-7 pb-8">
            <DashboardIdentity dashboard={view.dashboard} />
            <div className="max-w-md pt-7">
              <ViewerEmailForm slug={view.dashboard.slug} />
            </div>
          </div>
        </div>
      </main>
    );
  }

  const selectedWidget = resolveSelectedWidget(view.widgets, query.widget);
  const hoursData = selectedWidget?.key === "hours" ? await getHoursData(view.dashboard.id) : null;
  const statusData = selectedWidget?.key === "status" ? await getStatusData(view.dashboard.id) : null;
  const releasesData =
    selectedWidget?.key === "releases"
      ? partitionReleases(await listReleasesForDashboard(view.dashboard.id), easternDateOnly(new Date()))
      : null;
  const reportLinksData =
    selectedWidget?.key === "reports" ? await listReportLinksForDashboard(view.dashboard.id) : null;
  const requestHeaders = await headers();
  const dashboardPath = viewerDashboardPath({
    host: requestHeaders.get("host") ?? "",
    domains: dashboard?.domains ?? [],
    slug: view.dashboard.slug,
  });

  return (
    <main className="min-h-screen bg-page px-6 py-10 font-sans text-ink antialiased">
      <div className="mx-auto max-w-[1024px]">
        {view.kind === "preview" ? (
          <div className="mb-6 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">{PREVIEW_BANNER_LABEL}</p>
            <p className="mt-1">
              {view.dashboard.published ? PREVIEW_PUBLISHED_MESSAGE : PREVIEW_UNPUBLISHED_MESSAGE}
            </p>
          </div>
        ) : null}

        <div className="rounded-[20px] border border-line bg-card px-8 pt-7 pb-8">
          <DashboardIdentity dashboard={view.dashboard} />

          {selectedWidget ? (
            <>
              <WidgetTabs
                dashboardPath={dashboardPath}
                widgets={view.widgets}
                selectedKey={selectedWidget.key}
              />
              <PublicWidget
                widget={selectedWidget}
                hoursData={hoursData}
                statusData={statusData}
                releasesData={releasesData}
                reportLinksData={reportLinksData}
              />
            </>
          ) : (
            <p className="pt-7 text-muted">{NO_VISIBLE_WIDGETS_MESSAGE}</p>
          )}
        </div>
      </div>
    </main>
  );
}
