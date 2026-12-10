import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

function localize(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL(`/${routing.defaultLocale}/calendar`, request.url));
  }
  return intl(request);
}

export default async function proxy(request: NextRequest) {
  // API routes are not localized. With Clerk they still pass through here,
  // because a route can only ask Clerk who is signed in after Clerk has seen the request.
  const api = request.nextUrl.pathname.startsWith("/api/");
  if (process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    const { clerkMiddleware, createRouteMatcher } = await import("@clerk/nextjs/server");
    const isPublic = createRouteMatcher([
      "/",
      "/:locale/sign-in(.*)",
      "/:locale/sign-up(.*)",
      "/:locale/privacy(.*)",
      // The booking assistant is not a signed-in person; these routes check its key themselves.
      "/api/booking(.*)",
      // Vercel cron; the route checks CRON_SECRET itself.
      "/api/cron(.*)",
    ]);
    const handler = clerkMiddleware(async (auth, req) => {
      if (!isPublic(req)) await auth.protect();
      return api ? NextResponse.next() : localize(req);
    });
    return handler(request, {} as never);
  }
  return api ? NextResponse.next() : localize(request);
}

export const config = {
  matcher: ["/((?!_next|api|.*\\..*).*)", "/api/:path*"],
};
