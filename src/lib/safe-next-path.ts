/**
 * Only allow `next` values that are site-relative single-slash paths, so a
 * crafted `?next=//evil.com` cannot turn the login page into an open redirect.
 *
 * Kept out of `src/proxy.ts` so it can be unit tested without booting Next.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("/")) return null;
  if (value.startsWith("//")) return null;
  if (value.startsWith("/\\")) return null;
  return value;
}
