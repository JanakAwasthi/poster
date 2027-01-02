import Link from "next/link";

import { signOutAction } from "@/lib/actions/auth";
import { getViewer } from "@/lib/auth";
import { Mark, Wordmark } from "./brand";
import { ThemeToggle } from "./theme-toggle";
import { HeaderSearchInput } from "./header-search-input";
import { ScrollInk } from "./scroll-ink";

/* Signed-out visitors get no notices entry: seeing the live board starts
   at log in (the footer's board column follows the same rule). DynamicHeader
   swaps in AppHeader for sessions today, but if this header ever renders
   signed in, its anchors must target the wall — `/` redirects signed-in
   viewers to /home and swallows the hash. */
function navFor(signedIn: boolean) {
  return [
    { href: signedIn ? "/home" : "/#wall", label: "The board" },
    { href: signedIn ? "/home#categories" : "/#categories", label: "Categories" },
    { href: signedIn ? "/home#how" : "/#how", label: "How it works" },
  ];
}

/* Secondary actions stay quiet text links — the sign tabs carry the eye. */
const AUTH_LINK =
  "text-sm font-semibold text-board-ink/75 transition-colors hover:text-board-ink";

/* Nav labels are terminal tabs: hover floods the cell amber, like a
   gate status flipping. */
const NAV_LINK =
  "px-3 py-1.5 rounded-lg border border-transparent font-display font-semibold uppercase tracking-wide text-sm text-board-ink/75 transition-colors duration-200 hover:border-amber hover:bg-amber hover:text-on-accent";

/**
 * Marketing chrome for every signed-out route. It reads the session so the
 * right-hand slot flips with auth: signed out gets "Log in", signed in gets
 * "My wall" plus a real Log out button — the header should never advertise
 * a login the visitor already has.
 */
export async function SiteHeader() {
  const viewer = await getViewer();
  const signedIn = viewer.userId !== null;
  const NAV = navFor(signedIn);

  return (
    <header className="sticky top-0 z-[1100] border-b border-line bg-board">
      <ScrollInk />
      <div className="shell header-bar h-14">
        <div className="header-left">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-board-ink transition-colors hover:text-board-ink"
            aria-label="Poster, home"
          >
            <Mark className="h-9 w-9" />
            <Wordmark />
          </Link>

          <nav className="hidden items-center gap-6 min-[769px]:flex">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className={NAV_LINK}>
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        {!signedIn && (
          <div className="header-center hidden min-[769px]:block">
            <HeaderSearchInput />
          </div>
        )}

        <div className="header-right gap-2 sm:gap-3">
          <ThemeToggle />
          {signedIn ? (
            <>
              <Link href="/home" className={`${AUTH_LINK} hidden sm:block`}>
                My wall
              </Link>
              <form action={signOutAction}>
                <button type="submit" className={AUTH_LINK}>
                  Log out
                </button>
              </form>
              <Link
                href="/create"
                className="btn btn-signal !min-h-9 !px-3.5 !text-sm"
              >
                Post a notice
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className={`${AUTH_LINK} hidden sm:block`}>
                Log in
              </Link>
              <Link
                href="/signup"
                className="btn btn-signal !min-h-9 !px-3.5 !text-sm"
              >
                Post a notice
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
