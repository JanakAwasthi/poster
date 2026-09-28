import { DynamicHeader } from "@/components/dynamic-header";
import { SiteFooter } from "@/components/site-footer";

/**
 * Shell for every app route. Home is the shared wall — signed out it
 * renders the public SiteHeader, signed in the AppHeader with unread badges,
 * both via the shared DynamicHeader. Every other page calls `requireAuth`
 * itself (a Server Function can be reached from a path the proxy matcher
 * never sees), so no guard lives here anymore.
 * The footer sits after the flex-1 content so pages end the same way the
 * public ones do.
 */
export default async function AppLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-col">
      <DynamicHeader />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </div>
  );
}
