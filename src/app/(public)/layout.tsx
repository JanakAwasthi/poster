import type { ReactNode } from "react";

import { DynamicHeader } from "@/components/dynamic-header";
import { SiteFooter } from "@/components/site-footer";

/**
 * Shell for every public route (the landing wall, a notice, a profile,
 * auth pages): the shared DynamicHeader — marketing SiteHeader when signed
 * out, the AppHeader with unread counts when a member opens a post or a
 * profile — plus the footer, so no public page reaches the bottom bare.
 */
export default async function PublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <DynamicHeader />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </div>
  );
}
