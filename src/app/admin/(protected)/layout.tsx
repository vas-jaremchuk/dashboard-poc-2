import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdminSession } from "@/lib/session";
import { logoutAction } from "./actions";

/**
 * Guarded layout for every /admin page except /admin/login. Server-side session check: without a
 * valid cookie the page redirects to the login page. Admin server actions check the session again.
 */
export default async function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  const session = await requireAdminSession();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-6 py-3">
          <nav className="flex items-center gap-5 text-sm">
            <Link href="/admin" className="font-semibold text-gray-900">
              Reporting Dashboard
            </Link>
            <Link href="/admin/dashboards" className="text-gray-700 hover:text-gray-900">
              Dashboards
            </Link>
            <Link href="/admin/users" className="text-gray-700 hover:text-gray-900">
              Users
            </Link>
          </nav>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">{session.email}</span>
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-100"
              >
                Logout
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </div>
  );
}
