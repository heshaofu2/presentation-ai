import { isPublicPresentationPath } from "@/lib/presentation/share-link";
import { auth } from "@/server/auth";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/icon.svg") return NextResponse.next();

  if (isPublicPresentationPath(request.nextUrl.pathname)) {
    return NextResponse.next({
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  const session = await auth();
  const isAuthPage = request.nextUrl.pathname.startsWith("/auth/");

  // Always redirect from root to /presentation
  if (request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/presentation", request.url));
  }

  if (request.nextUrl.pathname === "/auth/signin" && session) {
    return NextResponse.redirect(new URL("/presentation", request.url));
  }

  // If user is not authenticated and trying to access a protected route, redirect to sign-in
  if (!session && !isAuthPage && !request.nextUrl.pathname.startsWith("/api")) {
    // Use the browser's origin when the app is served through a forwarded port.
    const callbackUrl = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    return NextResponse.redirect(
      new URL(
        `/auth/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`,
        request.url,
      ),
    );
  }

  const path = request.nextUrl.pathname;
  if (session && !session.user.aiEnabled &&
      (path === "/presentation/create" || path.startsWith("/presentation/generate/"))) {
    return NextResponse.redirect(new URL("/presentation", request.url));
  }

  return NextResponse.next();
}

// Add routes that should be protected by authentication
export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
