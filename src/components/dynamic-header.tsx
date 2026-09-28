import { getAuth } from "@/lib/auth";
import { AppHeader } from "@/components/app-header";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { SiteHeader } from "@/components/site-header";

/**
 * One header for both shells. Signed out it is the marketing SiteHeader;
 * signed in it reads the unread counts here (so AppHeader stays a pure
 * client view) and renders the app chrome. Poster and profile pages live
 * under (public) but are read by members too — routing them through this
 * component is what stops a signed-in reader from seeing marketing nav.
 * The phone bottom nav rides along as a sibling, so it never lands inside
 * <header> or <main>.
 */
export async function DynamicHeader() {
  const session = await getAuth();

  if (!session) {
    return (
      <>
        <SiteHeader />
        <MobileBottomNav profileId={null} />
      </>
    );
  }

  const [unreadNotifications, unreadMessages] = await Promise.all([
    session.supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null),
    session.supabase
      .from("conversation_participants")
      .select("conversation_id", { count: "exact", head: true })
      .eq("user_id", session.userId)
      .gt("unread_count", 0),
  ]);

  return (
    <>
      <AppHeader
        profile={session.profile}
        unreadNotifications={unreadNotifications.count ?? 0}
        unreadMessages={unreadMessages.count ?? 0}
      />
      <MobileBottomNav profileId={session.userId} />
    </>
  );
}
