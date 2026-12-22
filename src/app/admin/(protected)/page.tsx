import { requireAdminSession } from "@/lib/session";

export default async function AdminHomePage() {
  await requireAdminSession();

  return (
    <div>
      <h1 className="text-2xl font-semibold">Admin</h1>
      <p className="mt-2 text-gray-600">You are signed in. Use the navigation to open Dashboards or Users.</p>
    </div>
  );
}
