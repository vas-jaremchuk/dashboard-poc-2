import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { INVALID_LINK_MESSAGE, SIGN_IN_LINK_ERROR_PARAM, VIEWER_CODE_HEADING } from "@/lib/auth-messages";
import { DASHBOARD_NOT_AVAILABLE_MESSAGE } from "@/lib/dashboard-messages";
import { getDashboardBySlug } from "@/lib/dashboards";
import { resolvePublicDashboardView } from "@/lib/public-dashboard";
import { getAdminSession, getViewerSession } from "@/lib/session";
import { viewerDashboardPath } from "@/lib/viewer-auth";
import { ViewerCodeForm } from "../viewer-access";

// Rendered per request so builds work without DATABASE_URL and publishing changes show immediately.
export const dynamic = "force-dynamic";

interface VerifyPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ViewerVerifyPage({ params, searchParams }: VerifyPageProps) {
  const { slug } = await params;
  const [dashboard, adminSession, viewerSession, query, requestHeaders] = await Promise.all([
    getDashboardBySlug(slug),
    getAdminSession(),
    getViewerSession(),
    searchParams,
    headers(),
  ]);

  // Use the same access rule as the dashboard page: an admin previews any dashboard, and a viewer
  // session only counts while its dashboard is published and its email domain is still allowed.
  // A viewer who lost access is therefore shown the code form instead of being redirected back.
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

  const dashboardPath = viewerDashboardPath({
    host: requestHeaders.get("host") ?? "",
    domains: dashboard?.domains ?? [],
    slug: view.dashboard.slug,
  });

  if (view.kind === "preview" || view.kind === "viewer") {
    redirect(dashboardPath);
  }

  const errorParam = firstParam(query.error);
  const linkError = errorParam === SIGN_IN_LINK_ERROR_PARAM ? INVALID_LINK_MESSAGE : null;
  const initialEmail = firstParam(query.email) ?? "";

  return (
    <main className="min-h-screen bg-page px-6 py-10 font-sans text-ink antialiased">
      <div className="mx-auto max-w-[1024px]">
        <div className="rounded-[20px] border border-line bg-card px-8 pt-7 pb-8">
          <h1 className="text-[22px] leading-[1.25] font-semibold tracking-[-0.01em]">
            {view.dashboard.name}
          </h1>
          <p className="text-muted">{view.dashboard.clientName}</p>
          <h2 className="pt-6 text-xl leading-[1.3] font-semibold tracking-[-0.01em]">
            {VIEWER_CODE_HEADING}
          </h2>
          <div className="max-w-md pt-4">
            <ViewerCodeForm slug={view.dashboard.slug} defaultEmail={initialEmail} linkError={linkError} />
          </div>
          <p className="pt-6 text-sm text-muted">
            <Link href={dashboardPath} className="underline hover:text-ink">
              Request a new code or magic link
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
