// Magic-link handler for admin sign-in (docs/spec.md, "/auth/magic?token=…"). A route handler is
// used because it can verify the token, set the session cookie and redirect in one request. Admin
// links have no `d` parameter and failures show the generic refusal on /admin/login. Viewer links
// (`d=<slug>`) are added in RD-08. No failure reveals whether an address has access.
import { type NextRequest, NextResponse } from "next/server";
import { signInAdminWithMagicToken } from "@/lib/admin-auth";
import { SIGN_IN_LINK_ERROR_PARAM } from "@/lib/auth-messages";
import { ADMIN_SESSION_COOKIE, adminSessionCookieOptions, createAdminSessionToken } from "@/lib/session";

function refuseAdminLink(request: NextRequest): NextResponse {
  const loginUrl = new URL("/admin/login", request.url);
  loginUrl.searchParams.set("error", SIGN_IN_LINK_ERROR_PARAM);
  return NextResponse.redirect(loginUrl);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const result = await signInAdminWithMagicToken(token);

  if (!result.ok) return refuseAdminLink(request);

  const sessionToken = await createAdminSessionToken(result.email);
  const response = NextResponse.redirect(new URL("/admin", request.url));
  response.cookies.set(ADMIN_SESSION_COOKIE, sessionToken, adminSessionCookieOptions());
  return response;
}
