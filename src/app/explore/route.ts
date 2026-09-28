import { NextResponse, type NextRequest } from "next/server";

/**
 * Explore folded into Home — the wall has one address now. A 307 carries
 * the method and the query string, so old shared links
 * (`/explore?q=…&cat=…&tab=…`) land on the same search, chips and tab
 * order under `/home`.
 */
export async function GET(request: NextRequest) {
  const url = new URL("/home", request.url);
  url.search = request.nextUrl.search;
  return NextResponse.redirect(url, 307);
}
