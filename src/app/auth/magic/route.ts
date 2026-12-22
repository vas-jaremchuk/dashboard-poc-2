// Magic-link handler for admin and viewer sign-in (docs/spec.md, "/auth/magic?token=…"). A route
// handler is used because it can verify the token, set the session cookie and redirect in one
// request. Admin links have no `d` parameter and failures show the generic refusal on /admin/login.
// Viewer links carry `d=<slug>`, claim the token only for that dashboard, land on the dashboard and
// send refusals to its verify page. An unknown `d` stays on the public dashboard path. No failure
// reveals whether an address has access.
import { type NextRequest, NextResponse } from "next/server";
import { signInAdminWithMagicToken } from "@/lib/admin-auth";
import { SIGN_IN_LINK_ERROR_PARAM } from "@/lib/auth-messages";
import { dashboardSlugSchema, getDashboardBySlug } from "@/lib/dashboards";
import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
  createAdminSessionToken,
  createViewerSessionToken,
  VIEWER_SESSION_COOKIE,
  viewerSessionCookieOptions,
  viewerSessionMaxAge,
} from "@/lib/session";
import { signInViewerWithMagicToken, viewerDashboardPath, viewerVerifyPath } from "@/lib/viewer-auth";

function refuseAdminLink(request: NextRequest): NextResponse {
  const loginUrl = new URL("/admin/login", request.url);
  loginUrl.searchParams.set("error", SIGN_IN_LINK_ERROR_PARAM);
  return NextResponse.redirect(loginUrl);
}

/** Unknown or invalid viewer `d` stays on the public dashboard path, which shows not available. */
function refuseUnknownViewerDashboard(request: NextRequest, dashboardSlug: string): NextResponse {
  const parsed = dashboardSlugSchema.safeParse(dashboardSlug);
  // `-` cannot be a real slug, so an invalid `d` still lands on the public not-available page.
  const destination = parsed.success ? `/d/${parsed.data}` : "/d/-";
  return NextResponse.redirect(new URL(destination, request.url));
}

async function handleViewerMagic(
  request: NextRequest,
  dashboardSlug: string,
  token: string,
): Promise<NextResponse> {
  const dashboard = await getDashboardBySlug(dashboardSlug);
  if (!dashboard) return refuseUnknownViewerDashboard(request, dashboardSlug);

  const host = request.nextUrl.hostname;
  const result = await signInViewerWithMagicToken({ dashboard, token });
  if (!result.ok) {
    const verifyUrl = new URL(
      viewerVerifyPath({ host, domains: dashboard.domains, slug: dashboard.slug }),
      request.url,
    );
    verifyUrl.searchParams.set("error", SIGN_IN_LINK_ERROR_PARAM);
    return NextResponse.redirect(verifyUrl);
  }

  const sessionToken = await createViewerSessionToken({
    email: result.email,
    dashboardId: result.dashboardId,
    expiresAt: result.expiresAt,
  });
  const destination = viewerDashboardPath({
    host,
    domains: dashboard.domains,
    slug: dashboard.slug,
  });
  const response = NextResponse.redirect(new URL(destination, request.url));
  response.cookies.set(
    VIEWER_SESSION_COOKIE,
    sessionToken,
    viewerSessionCookieOptions(viewerSessionMaxAge(result.expiresAt)),
  );
  return response;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const dashboardSlug = request.nextUrl.searchParams.get("d");
  if (dashboardSlug !== null) {
    return handleViewerMagic(request, dashboardSlug, token);
  }

  const result = await signInAdminWithMagicToken(token);

  if (!result.ok) return refuseAdminLink(request);

  const sessionToken = await createAdminSessionToken(result.email);
  const response = NextResponse.redirect(new URL("/admin", request.url));
  response.cookies.set(ADMIN_SESSION_COOKIE, sessionToken, adminSessionCookieOptions());
  return response;
}
