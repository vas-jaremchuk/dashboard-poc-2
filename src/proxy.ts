// Dashboard domain routing (docs/spec.md, "Architecture"): maps a dashboard's own domain to its
// dashboard at / and /verify by rewriting to the existing /d/[slug] routes, so viewer access,
// previews, unpublished handling and widgets stay identical on both addresses.
import { type NextRequest, NextResponse } from "next/server";
import { getDashboardByDomain } from "@/lib/dashboards";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  if (pathname !== "/" && pathname !== "/verify") return NextResponse.next();

  const host = request.headers.get("host") ?? request.nextUrl.host;
  const dashboard = await getDashboardByDomain(host);
  if (!dashboard) return NextResponse.next();

  const destination = request.nextUrl.clone();
  destination.pathname = pathname === "/" ? `/d/${dashboard.slug}` : `/d/${dashboard.slug}/verify`;
  return NextResponse.rewrite(destination);
}

export const config = {
  matcher: ["/", "/verify"],
};
