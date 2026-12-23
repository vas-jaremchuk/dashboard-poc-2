import Link from "next/link";
import { notFound } from "next/navigation";
import { getDashboardById } from "@/lib/dashboards";
import { requireAdminSession } from "@/lib/session";
import { canonicalWidgets } from "@/lib/widgets";
import { DashboardDetailsForm, DashboardSettingsForm, DeleteDashboardControl } from "../dashboard-forms";

export default async function DashboardSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminSession();
  const { id } = await params;
  const dashboard = await getDashboardById(id);
  if (!dashboard) notFound();

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-3 text-sm">
          <Link href="/admin/dashboards" className="text-gray-700 underline hover:text-gray-900">
            Dashboards
          </Link>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">{dashboard.name}</h1>
            <p className="mt-1 text-sm text-gray-600">
              {dashboard.clientName} · /d/{dashboard.slug}
              {dashboard.domains.length > 0 ? ` · ${dashboard.domains.join(", ")}` : ""} ·{" "}
              {dashboard.published ? "Published" : "Unpublished"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/admin/dashboards/${dashboard.id}/lists`}
              className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Lists
            </Link>
            <Link
              href={`/admin/dashboards/${dashboard.id}/data`}
              className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Weekly data
            </Link>
            <a
              href={`/d/${dashboard.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Preview
            </a>
          </div>
        </div>
      </div>

      <section>
        <h2 className="text-lg font-medium">Details</h2>
        <div className="mt-3 max-w-xl">
          <DashboardDetailsForm
            dashboardId={dashboard.id}
            initialValues={{
              name: dashboard.name,
              clientName: dashboard.clientName,
              slug: dashboard.slug,
              domains: dashboard.domains.join("\n"),
              allowedDomains: dashboard.allowedDomains.join("\n"),
              logoUrl: dashboard.logoUrl ?? "",
            }}
          />
        </div>
      </section>

      <section>
        <h2 className="text-lg font-medium">Publishing and widgets</h2>
        <div className="mt-3 max-w-xl">
          <DashboardSettingsForm
            dashboardId={dashboard.id}
            initialValues={{
              published: dashboard.published,
              enabledWidgets: canonicalWidgets(dashboard.enabledWidgets),
            }}
          />
        </div>
      </section>

      <section className="rounded border border-red-200 bg-white p-4">
        <h2 className="text-lg font-medium text-red-800">Delete dashboard</h2>
        <p className="mt-1 text-sm text-gray-600">
          Deleting removes the dashboard, its data and its public address.
        </p>
        <div className="mt-3">
          <DeleteDashboardControl dashboardId={dashboard.id} dashboardName={dashboard.name} />
        </div>
      </section>
    </div>
  );
}
