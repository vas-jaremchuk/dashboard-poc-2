import { listAdminUsers } from "@/lib/admin-users";
import { requireAdminSession } from "@/lib/session";
import { AddAdminUserForm, DeleteAdminUserControl } from "./user-forms";

/** Formats a sign-in timestamp deterministically on the server; missing values show "Never". */
function formatLastSignIn(value: Date | null): string {
  if (!value) return "Never";
  const formatted = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value);
  return `${formatted} UTC`;
}

export default async function AdminUsersPage() {
  const session = await requireAdminSession();
  const actorEmail = session.email.trim().toLowerCase();
  const admins = await listAdminUsers();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="mt-2 text-sm text-gray-600">
          Admins sign in with an email code or magic link. Superusers come from the deployment settings.
        </p>
      </div>

      <section>
        <h2 className="text-lg font-medium">Add admin</h2>
        <div className="mt-3 max-w-md">
          <AddAdminUserForm />
        </div>
      </section>

      <section>
        <h2 className="text-lg font-medium">Admins</h2>
        {admins.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No admins yet.</p>
        ) : (
          <div className="mt-3 overflow-hidden rounded border border-gray-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-gray-700">
                <tr>
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">Last sign-in</th>
                  <th className="px-4 py-2 font-medium">Role</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((admin) => (
                  <tr key={admin.email} className="border-b border-gray-100 last:border-b-0">
                    <td className="px-4 py-3 text-gray-900">
                      {admin.email}
                      {admin.email === actorEmail ? (
                        <span className="ml-2 text-xs text-gray-500">(you)</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{formatLastSignIn(admin.lastLoginAt)}</td>
                    <td className="px-4 py-3 text-gray-700">
                      {admin.role === "superuser" ? "Superuser" : "Admin"}
                    </td>
                    <td className="px-4 py-3">
                      {admin.role === "superuser" ? (
                        <span className="text-gray-500">—</span>
                      ) : (
                        <DeleteAdminUserControl email={admin.email} />
                      )}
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
