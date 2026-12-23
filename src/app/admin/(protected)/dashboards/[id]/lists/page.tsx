import Link from "next/link";
import { notFound } from "next/navigation";
import { getDashboardById } from "@/lib/dashboards";
import { listReleasesForDashboard } from "@/lib/releases";
import { listReportLinksForDashboard } from "@/lib/report-links";
import { requireAdminSession } from "@/lib/session";
import { AddReleaseForm, ReleasesList } from "./releases-forms";
import { AddReportLinkForm, ReportLinksList } from "./reports-forms";

export const dynamic = "force-dynamic";

const navButtonClass =
  "rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100";

export default async function DashboardListsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminSession();
  const { id } = await params;
  const dashboard = await getDashboardById(id);
  if (!dashboard) notFound();

  const [releases, reportLinks] = await Promise.all([
    listReleasesForDashboard(dashboard.id),
    listReportLinksForDashboard(dashboard.id),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-gray-600">
          <Link href="/admin/dashboards" className="text-gray-700 underline hover:text-gray-900">
            Dashboards
          </Link>
          <span aria-hidden="true">/</span>
          <Link
            href={`/admin/dashboards/${dashboard.id}`}
            className="text-gray-700 underline hover:text-gray-900"
          >
            {dashboard.name}
          </Link>
          <span aria-hidden="true">/</span>
          <span>Lists</span>
        </nav>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Lists</h1>
            <p className="mt-1 text-sm text-gray-600">
              {dashboard.name} · {dashboard.clientName} · /d/{dashboard.slug}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/admin/dashboards/${dashboard.id}`} className={navButtonClass}>
              Settings
            </Link>
            <Link href={`/admin/dashboards/${dashboard.id}/data`} className={navButtonClass}>
              Weekly data
            </Link>
            <a
              href={`/d/${dashboard.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={navButtonClass}
            >
              Preview
            </a>
          </div>
        </div>
      </div>

      <section className="rounded border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-medium text-gray-900">Releases</h2>
        <p className="mt-1 text-sm text-gray-600">
          Website, date and description for each release. Not tied to a week.
        </p>
        <div className="mt-4">
          <AddReleaseForm dashboardId={dashboard.id} />
        </div>
        <ReleasesList dashboardId={dashboard.id} releases={releases} />
      </section>

      <section className="rounded border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-medium text-gray-900">Reports &amp; Documentation</h2>
        <p className="mt-1 text-sm text-gray-600">
          Title, URL and report date for each link. Shown newest first. Links open in a new tab.
        </p>
        <div className="mt-4">
          <AddReportLinkForm dashboardId={dashboard.id} />
        </div>
        <ReportLinksList dashboardId={dashboard.id} reportLinks={reportLinks} />
      </section>
    </div>
  );
}
