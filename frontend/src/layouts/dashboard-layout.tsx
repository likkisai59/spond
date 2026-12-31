"use client";

import * as React from "react";
import { BAND_CLIENT_NAV, BAND_ARTIST_NAV, BAND_VENUE_NAV, PRODUCT_CONFIGS, SPORTS_NAV, OWNER_NAV, DOCTOR_NAV, ROUTES } from "@/constants";
import { useSidebar } from "@/hooks";
import { usePathname } from "next/navigation";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectAllGroups, selectAllConversations, selectUnreadMessagesCount } from "@/store/sports/selectors";
import { fetchGroupsThunk } from "@/store/sports/groups-slice";
import { fetchEventsThunk } from "@/store/sports/events-slice";
import { fetchPollsThunk } from "@/store/sports/polls-slice";
import { fetchPaymentsThunk } from "@/store/sports/payments-slice";
import { fetchConversations, markAsReadThunk, messageReceived } from "@/store/sports/messages-slice";
import { fetchNotifications, notificationAdded } from "@/store/slices/notification-slice";
import { canUserAccessFeatureInGroups } from "@/sports/utils/permissions";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { Sidebar, SidebarNav } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { LogoMark } from "@/components/shared/brand";
import { pathToBreadcrumbs } from "@/utils/helpers";
import type { FeatureToggles, ProductKey } from "@/types";
import { cn } from "@/utils/cn";
import { notificationWs } from "@/features/notifications/websocket";

const ROUTE_FEATURE_MAP: Partial<Record<string, keyof FeatureToggles>> = {
  [ROUTES.SPORTS_EVENTS]: "events",
  [ROUTES.SPORTS_ATTENDANCE]: "attendance",
  [ROUTES.SPORTS_POLLS]: "polls",
  [ROUTES.SPORTS_PAYMENTS]: "payments",
  [ROUTES.SPORTS_MESSAGES]: "chat",
  [ROUTES.SPORTS_FILES]: "files",
  [ROUTES.SPORTS_PCMA_ADMIN]: "pcma",
  [ROUTES.SPORTS_PCMA_PLAYER]: "pcma",
};

export interface DashboardLayoutProps {
  product: ProductKey;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
}

export function DashboardLayout({
  product,
  sidebarFooter,
  children,
}: DashboardLayoutProps) {
  const [mounted, setMounted] = React.useState(false);
  const { isCollapsed, toggle, isMobileOpen, openMobile, closeMobile } =
    useSidebar();

  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const unreadMessagesCount = useAppSelector(selectUnreadMessagesCount);
  const groups = useAppSelector(selectAllGroups);
  const conversations = useAppSelector(selectAllConversations);
  const activeConversationId = useAppSelector((state) => state.sports.messages.activeConversationId);
  const pathname = usePathname();

  const conversationsRef = React.useRef(conversations);
  conversationsRef.current = conversations;
  const activeConversationIdRef = React.useRef(activeConversationId);
  activeConversationIdRef.current = activeConversationId;
  const userIdRef = React.useRef(user?.id);
  userIdRef.current = user?.id;

  React.useEffect(() => {
    setMounted(true);
    dispatch(fetchNotifications());
    if (product === "sports") {
      dispatch(fetchConversations());
      dispatch(fetchGroupsThunk());
    }
  }, [dispatch, product]);

  // Keep Sports data synced automatically on tab focus and every 5s when visible
  React.useEffect(() => {
    if (product !== "sports" || !accessToken) return;
    let lastSync = Date.now();

    const syncSportsData = (force = false) => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const now = Date.now();
      if (!force && now - lastSync < 2000) return;
      lastSync = now;
      dispatch(fetchGroupsThunk());
      dispatch(fetchEventsThunk());
      dispatch(fetchPollsThunk());
      dispatch(fetchPaymentsThunk());
      dispatch(fetchNotifications());
    };

    const handleFocus = () => syncSportsData(false);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncSportsData(false);
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    const timer = window.setInterval(() => syncSportsData(true), 5000);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(timer);
    };
  }, [dispatch, product, accessToken]);
  
  React.useEffect(() => {
    if (accessToken) {
      notificationWs.connect(accessToken);
    }
    
    const unsubscribeNotif = notificationWs.onNotification((notification) => {
      // Notification is already an object from backend, dispatch to add it to state
      dispatch(notificationAdded({
        title: notification.title,
        message: notification.message,
        variant: "info"
      }));

      const notifType =
        notification.notification_type ||
        (notification as { notificationType?: string }).notificationType;
      if (product === "sports" && notifType === "GROUP_ROLE_UPDATED") {
        dispatch(fetchGroupsThunk());
      }
    });

    const unsubscribeMessaging = notificationWs.onMessagingEvent((rawEvent) => {
      if (product !== "sports") return;
      const evt = rawEvent as {
        event?: string;
        data?: {
          id?: string;
          _id?: string;
          conversation_id?: string;
          conversationId?: string;
          groupId?: string;
          sender_id?: string;
          senderId?: string;
          sender_name?: string;
          senderName?: string;
          content?: string;
          created_at?: string;
          sentAt?: string;
        };
      };
      if (evt?.event !== "message.created" || !evt.data) return;

      const msg = evt.data;
      const convId = msg.conversationId || msg.conversation_id;
      const groupId = msg.groupId;
      const senderId = msg.senderId || msg.sender_id || "";
      const currentUserId = userIdRef.current;

      if (!convId || (currentUserId && senderId === currentUserId)) return;

      const matchedConv = conversationsRef.current.find(
        (c) => c.id === convId || (groupId ? c.id === groupId || c.groupId === groupId : false)
      );

      if (!matchedConv) {
        dispatch(fetchConversations());
        return;
      }

      dispatch(
        messageReceived({
          conversationId: convId,
          groupId,
          currentUserId,
          message: {
            id: msg.id || msg._id || `ws-${Date.now()}`,
            senderId,
            senderName: msg.senderName || msg.sender_name || "Member",
            content: msg.content || "",
            sentAt: msg.sentAt || msg.created_at || new Date().toISOString(),
            isMine: false,
          },
        })
      );

      const activeId = activeConversationIdRef.current;
      if (activeId && (activeId === matchedConv.id || (matchedConv.groupId && activeId === matchedConv.groupId))) {
        dispatch(markAsReadThunk(matchedConv.id));
      }
    });
    
    return () => {
      unsubscribeNotif();
      unsubscribeMessaging();
      if (accessToken) {
        notificationWs.disconnect();
      }
    };
  }, [accessToken, dispatch, product]);

  const effectiveRole = user?.role || (pathname?.includes("/band/artist") || pathname?.includes("/band/bands") ? "artist" : pathname?.includes("/band/venue") ? "venue_owner" : "client");

  const sportsNav = React.useMemo(() => {
    return SPORTS_NAV.map((section) => {
      const visibleItems = section.items.filter((item) => {
        const featureKey = ROUTE_FEATURE_MAP[item.href];
        if (featureKey && !canUserAccessFeatureInGroups(groups, user, featureKey)) {
          return false;
        }
        return true;
      });

      return {
        ...section,
        items: visibleItems.map((item) => {
          if (item.href === ROUTES.SPORTS_MESSAGES) {
            return { ...item, badge: unreadMessagesCount > 0 ? unreadMessagesCount : undefined };
          }
          if (item.href === ROUTES.SPORTS_PCMA_ADMIN && user?.role === "player") {
            return { ...item, label: "My PCMA Clearance", href: ROUTES.SPORTS_PCMA_PLAYER };
          }
          return item;
        }),
      };
    }).filter((section) => section.items.length > 0);
  }, [groups, user, unreadMessagesCount]);

  const sections =
    !mounted
      ? []
      : product === "sports"
      ? user?.role === "doctor"
        ? DOCTOR_NAV
        : (user?.role === "venue_owner" || user?.role === "sports_venue_owner")
          ? OWNER_NAV
          : sportsNav
      : effectiveRole === "artist" || effectiveRole === "band"
        ? BAND_ARTIST_NAV
        : effectiveRole === "venue_owner"
          ? BAND_VENUE_NAV
          : BAND_CLIENT_NAV;
  const config = PRODUCT_CONFIGS[product];

  const breadcrumbs = pathToBreadcrumbs(`/${product}`);
  breadcrumbs[1] = { label: config.name, href: config.href };

  return (
    <div className="min-h-screen bg-background" suppressHydrationWarning>
      {mounted && (
        <>
          <div className="hidden lg:block">
            <div className="fixed inset-y-0 left-0 z-30">
              <Sidebar
                sections={sections}
                collapsed={isCollapsed}
                onToggleCollapse={toggle}
                workspaceLabel={config.name}
                footer={sidebarFooter}
              />
            </div>
          </div>

          <Drawer open={isMobileOpen} onOpenChange={(open) => !open && closeMobile()}>
            <DrawerContent side="left">
              <div className="flex h-full flex-col">
                <div className="flex h-16 shrink-0 items-center border-b border-border/70 px-4">
                  <LogoMark />
                  <span className="ml-2.5 truncate text-sm font-extrabold text-primary">
                    {config.name}
                  </span>
                </div>
                <SidebarNav sections={sections} collapsed={false} onNavigate={closeMobile} />
                {sidebarFooter ? (
                  <div className="mt-auto border-t border-border/70 px-3 py-3">
                    {sidebarFooter}
                  </div>
                ) : null}
              </div>
            </DrawerContent>
          </Drawer>
        </>
      )}

      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding] duration-200",
          mounted && isCollapsed
            ? "lg:pl-[var(--sidebar-collapsed-width)]"
            : mounted
              ? "lg:pl-[var(--sidebar-width)]"
              : ""
        )}
        suppressHydrationWarning
      >
        {mounted && <Topbar breadcrumbs={breadcrumbs} onOpenMobileNav={openMobile} />}
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
