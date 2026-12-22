import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  let refreshedCookies: { name: string; value: string; options: CookieOptions }[] = [];

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        refreshedCookies = cookiesToSet;
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Verify and refresh the cookie session before application routes use it.
  const { data: claimsResult } = await supabase.auth.getClaims();
  const claims = claimsResult?.claims;
  const appMetadata = claims?.app_metadata;
  const mustChangePassword = appMetadata && typeof appMetadata === "object"
    && (appMetadata as Record<string, unknown>).must_change_password === true;
  const pathname = request.nextUrl.pathname;
  if (mustChangePassword && pathname !== "/change-password" && pathname !== "/login") {
    const redirectResponse = NextResponse.redirect(new URL("/change-password", request.url));
    refreshedCookies.forEach(({ name, value, options }) => redirectResponse.cookies.set(name, value, options));
    return redirectResponse;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
