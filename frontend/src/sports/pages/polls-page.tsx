"use client";

import { useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { Plus, Vote } from "lucide-react";
import { useAuth } from "@/hooks";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyCard } from "@/components/cards";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchPollsThunk } from "@/store/sports/polls-slice";
import {
  selectActivePolls,
  selectAllGroups,
  selectClosedPolls,
} from "@/store/sports/selectors";
import { getUserRoleInGroup } from "../utils/permissions";
import { PollCard } from "../components/poll-card";
import { PollTrackerPanel } from "../components/poll-tracker-panel";
import { ROUTES } from "@/constants";

export function PollsPage() {
  const { user: currentUser } = useAuth();
  const dispatch = useAppDispatch();
  const activePolls = useAppSelector(selectActivePolls);
  const closedPolls = useAppSelector(selectClosedPolls);
  const groups = useAppSelector(selectAllGroups);
  const groupNames = Object.fromEntries(groups.map((g) => [g.id, g.name]));

  const isGlobalAdmin =
    currentUser?.role === "admin" ||
    currentUser?.role === "super_admin" ||
    currentUser?.role === "sports_admin";

  const canManageGroup = useCallback(
    (groupId: string): boolean => {
      if (!currentUser) return false;
      if (isGlobalAdmin) return true;
      const group = groups.find((g) => g.id === groupId);
      if (!group) return false;
      const groupRole = getUserRoleInGroup(group, currentUser);
      return groupRole === "owner" || groupRole === "admin";
    },
    [currentUser, groups, isGlobalAdmin]
  );

  const isClubAdmin = useMemo(() => {
    if (!currentUser) return false;
    if (isGlobalAdmin) return true;
    const managesAnyGroup = groups.some((g) => {
      const groupRole = getUserRoleInGroup(g, currentUser);
      return groupRole === "owner" || groupRole === "admin";
    });
    if (managesAnyGroup) return true;
    return currentUser.role === "member" && groups.length === 0;
  }, [currentUser, groups, isGlobalAdmin]);

  const trackedPolls = useMemo(
    () =>
      [...activePolls, ...closedPolls].filter((poll) =>
        canManageGroup(poll.groupId)
      ),
    [activePolls, closedPolls, canManageGroup]
  );

  useEffect(() => {
    dispatch(fetchPollsThunk());
  }, [dispatch]);

  return (
    <PageContainer as="main">
      <Breadcrumb
        items={[
          { label: "Home", href: ROUTES.HOME },
          { label: "Sports", href: ROUTES.SPORTS },
          { label: "Polls" },
        ]}
        className="mb-4"
      />

      <PageHeader
        title="Polls"
        description="Gather votes from members on venues, kits, tour destinations and more."
        actions={
          isClubAdmin ? (
            <Button asChild variant="accent">
              <Link href={ROUTES.SPORTS_POLLS_CREATE}>
                <Plus />
                Create poll
              </Link>
            </Button>
          ) : undefined
        }
      />

      <Tabs defaultValue="active" className="mt-6">
        <TabsList>
          <TabsTrigger value="active">Active ({activePolls.length})</TabsTrigger>
          <TabsTrigger value="closed">Closed ({closedPolls.length})</TabsTrigger>
          {isClubAdmin ? (
            <TabsTrigger value="tracking">
              Poll Tracker ({trackedPolls.length})
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="active" className="mt-6">
          {activePolls.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              {activePolls.map((poll) => (
                <PollCard
                  key={poll.id}
                  poll={poll}
                  groupName={groupNames[poll.groupId]}
                  canManage={canManageGroup(poll.groupId)}
                />
              ))}
            </div>
          ) : (
            <EmptyCard
              icon={Vote}
              title="No active polls"
              description="Create a poll and members can vote instantly."
              action={
                isClubAdmin ? (
                  <Button asChild variant="accent">
                    <Link href={ROUTES.SPORTS_POLLS_CREATE}>Create poll</Link>
                  </Button>
                ) : undefined
              }
            />
          )}
        </TabsContent>

        <TabsContent value="closed" className="mt-6">
          {closedPolls.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              {closedPolls.map((poll) => (
                <PollCard
                  key={poll.id}
                  poll={poll}
                  groupName={groupNames[poll.groupId]}
                  canManage={canManageGroup(poll.groupId)}
                />
              ))}
            </div>
          ) : (
            <EmptyCard
              title="No closed polls"
              description="Finished polls will be archived here with their results."
            />
          )}
        </TabsContent>

        {isClubAdmin ? (
          <TabsContent value="tracking" className="mt-6">
            <PollTrackerPanel polls={trackedPolls} groupNames={groupNames} />
          </TabsContent>
        ) : null}
      </Tabs>
    </PageContainer>
  );
}
