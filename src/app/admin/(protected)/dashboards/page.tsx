import Link from "next/link";
import { listDashboards } from "@/lib/dashboards";
import { requireAdminSession } from "@/lib/session";
import { CreateDashboardForm } from "./dashboard-forms";

/** Formats a last-update timestamp deterministically on the server, in UTC. */
function formatLastUpdate(value: Date): string {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value);
  return `${formatted} UTC`;
}

export default async function AdminDashboardsPage() {
  await requireAdminSession();
  const dashboards = await listDashboards();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboards</h1>
        <p className="mt-2 text-sm text-gray-600">
          Create a dashboard for each client, then enter its weekly data and publish it when it is ready.
        </p>
      </div>

      <section>
        <h2 className="text-lg font-medium">Create dashboard</h2>
        <div className="mt-3 max-w-xl">
          <CreateDashboardForm />
        </div>
      </section>

      <section>
        <h2 className="text-lg font-medium">All dashboards</h2>
        {dashboards.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No dashboards yet.</p>
        ) : (
          <div className="mt-3 overflow-hidden rounded border border-gray-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-gray-700">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Client</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Last update</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {dashboards.map((dashboard) => (
                  <tr key={dashboard.id} className="border-b border-gray-100 last:border-b-0">
                    <td className="px-4 py-3 text-gray-900">
                      <Link
                        href={`/admin/dashboards/${dashboard.id}`}
                        className="font-medium text-gray-900 underline hover:text-gray-700"
                      >
                        {dashboard.name}
                      </Link>
                      <span className="ml-2 text-xs text-gray-500">/d/{dashboard.slug}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{dashboard.clientName}</td>
                    <td className="px-4 py-3 text-gray-700">
                      {dashboard.published ? "Published" : "Unpublished"}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{formatLastUpdate(dashboard.updatedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/admin/dashboards/${dashboard.id}`}
                          className="text-gray-800 underline hover:text-gray-600"
                        >
                          Settings
                        </Link>
                        <a
                          href={`/d/${dashboard.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-800 underline hover:text-gray-600"
                        >
                          Preview
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
