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
  if (process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    const { clerkMiddleware, createRouteMatcher } = await import("@clerk/nextjs/server");
    const isPublic = createRouteMatcher([
      "/",
      "/:locale/sign-in(.*)",
      "/:locale/sign-up(.*)",
    ]);
    const handler = clerkMiddleware(async (auth, req) => {
      if (!isPublic(req)) await auth.protect();
      return localize(req);
    });
    return handler(request, {} as never);
  }
  return localize(request);
}

export const config = {
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
