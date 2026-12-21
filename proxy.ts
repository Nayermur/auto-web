import { NextResponse, type NextRequest } from "next/server";
import { siteForHost } from "./lib/sites";

const PRIVATE = /^\/(office|api\/office|api\/admin)(\/|$)/;

export function proxy(req: NextRequest) {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase().split(":")[0];
  const url = req.nextUrl;
  const site = siteForHost(host);

  if (site) {
    // Secondary domains (www., old subdomains) go to the primary domain.
    if (host !== site.domains[0]) {
      return NextResponse.redirect(`https://${site.domains[0]}${url.pathname}${url.search}`, 301);
    }
    if (PRIVATE.test(url.pathname) || url.pathname.startsWith("/site/")) {
      return new NextResponse("Not found", { status: 404 });
    }
    if (url.pathname.startsWith("/api/")) return NextResponse.next();
    const target = url.clone();
    const path = url.pathname === "/" ? "" : url.pathname === "/sitemap.xml" ? "/sitemap-xml" : url.pathname;
    target.pathname = `/site/${site.id}${path}`;
    return NextResponse.rewrite(target);
  }

  // Any other host (the Vercel project URL, localhost) is the private office.
  if (url.pathname === "/") {
    const target = url.clone();
    target.pathname = "/office/index.html";
    return NextResponse.rewrite(target);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
