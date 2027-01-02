import Link from "next/link";

import { getViewer } from "@/lib/auth";
import { signOutAction } from "@/lib/actions/auth";
import { Mark, Wordmark } from "./brand";

/**
 * Absolute hrefs throughout: the footer renders on every route (landing,
 * explore, the app shell), so `#wall`-style anchors must carry `/#` to
 * survive pages that are not the landing page. The Account column reads
 * the session so a signed-in visitor is never offered a "Log in".
 */
const BOARD_LINKS = [
  { href: "/home", label: "Browse notices" },
  { href: "/#categories", label: "Categories" },
  { href: "/#how", label: "How it works" },
];

/* `/` redirects signed-in visitors to /home, so their anchors point at the
   wall's own sections instead of the landing they can never reach. */
const BOARD_LINKS_IN = [
  { href: "/home", label: "Browse notices" },
  { href: "/home#categories", label: "Categories" },
  { href: "/home#how", label: "How it works" },
];

const SIGNED_OUT_ACCOUNT = [
  { href: "/login", label: "Log in" },
  { href: "/signup", label: "Create an account" },
  { href: "/forgot-password", label: "Reset password" },
];

const SIGNED_IN_ACCOUNT = [
  { href: "/home", label: "My wall" },
  { href: "/settings", label: "Settings" },
  { href: "/create", label: "Post a notice" },
];

export async function SiteFooter() {
  const viewer = await getViewer();
  const signedIn = viewer.userId !== null;
  const accountLinks = signedIn ? SIGNED_IN_ACCOUNT : SIGNED_OUT_ACCOUNT;
  // Guests are pointed at log in instead of the live board — notices
  // behind the login gate, same rule as the header nav.
  const boardLinks = signedIn
    ? BOARD_LINKS_IN
    : [{ href: "/login", label: "Log in to browse" }, ...BOARD_LINKS.slice(1)];

  return (
    <footer className="bg-board text-board-ink">
      {/* The runway centreline runs up to the strip. */}
      <div className="awning" aria-hidden="true" />
      <div className="shell py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-board-ink"
              aria-label="Poster, home"
            >
              <Mark className="h-9 w-9" />
              <Wordmark />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-board-ink/70">
              The noticeboard for Nepal. Built for Nepal — two languages,
              every municipality, no advertising.
            </p>
            <p className="deva mt-5 text-sm text-board-ink/55">
              काठमाडौँ, नेपाल
            </p>

            {viewer.userId !== null ? (
              <form action={signOutAction} className="mt-5">
                <button
                  type="submit"
                  className="text-sm font-medium text-board-ink/70 transition-colors hover:text-board-ink"
                >
                  Log out
                </button>
              </form>
            ) : null}
          </div>

          <nav aria-label="The board">
            <h2 className="eyebrow">The board</h2>
            <ul className="mt-4 space-y-2">
              {boardLinks.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-sm text-board-ink/70 transition-colors hover:text-board-ink"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Account">
            <h2 className="eyebrow">Account</h2>
            <ul className="mt-4 space-y-2">
              {accountLinks.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-sm text-board-ink/70 transition-colors hover:text-board-ink"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-board-ink/15 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="mono text-board-ink/55">
            © {new Date().getFullYear()} Poster · नेपाली &amp; English
          </p>
          <p className="text-xs text-board-ink/55">
            Notices are written by the people and offices who posted them.
          </p>
        </div>
      </div>
    </footer>
  );
}
