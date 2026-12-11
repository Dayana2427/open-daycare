import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

const PUBLIC_ROUTES = new Set(["/login", "/activate"]);
const DEFAULT_AUTHENTICATED_PATH = "/";
const CACHE_HEADERS = ["cache-control", "expires", "pragma"] as const;

function redirectWithSession(
  destination: URL,
  supabaseResponse: NextResponse,
): NextResponse {
  const redirectResponse = NextResponse.redirect(destination);

  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });

  for (const header of CACHE_HEADERS) {
    const value = supabaseResponse.headers.get(header);

    if (value) {
      redirectResponse.headers.set(header, value);
    }
  }

  return redirectResponse;
}

export async function proxy(request: NextRequest) {
  const { claims, supabaseResponse } = await updateSession(request);
  const { pathname, search } = request.nextUrl;
  const isPublicRoute = PUBLIC_ROUTES.has(pathname);

  if (!claims && !isPublicRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);

    return redirectWithSession(loginUrl, supabaseResponse);
  }

  if (claims && pathname === "/login") {
    const feedUrl = request.nextUrl.clone();
    feedUrl.pathname = DEFAULT_AUTHENTICATED_PATH;
    feedUrl.search = "";

    return redirectWithSession(feedUrl, supabaseResponse);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
