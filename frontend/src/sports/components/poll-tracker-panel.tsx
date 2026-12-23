"use client";

import { BarChart3, CalendarClock, CheckCircle2, Users } from "lucide-react";
import { Card } from "@/components/shared/card";
import { EmptyCard } from "@/components/cards";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { StatusBadge } from "./status-badge";
import { isPollExpired } from "@/store/sports/selectors";
import { formatDate } from "@/utils/date";
import { getInitials } from "@/utils/helpers";
import type { PollOptionBreakdown, SportsPoll } from "@/types";
import { cn } from "@/utils/cn";

export interface PollTrackerPanelProps {
  polls: SportsPoll[];
  groupNames: Record<string, string>;
}

/** Club admin tracker showing per-poll participation percentage and who voted for each option. */
export function PollTrackerPanel({ polls, groupNames }: PollTrackerPanelProps) {
  if (polls.length === 0) {
    return (
      <EmptyCard
        icon={BarChart3}
        title="No polls to track"
        description="Create a poll for your group to track member votes and percentages here."
      />
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2">
      {polls.map((poll) => {
        const isClosed = poll.status === "Closed" || isPollExpired(poll.expiresAt);
        const totalVotes = poll.options.reduce((sum, opt) => sum + opt.votes, 0);
        const totalMembers = poll.totalMembers ?? 0;
        const totalVoters = poll.totalVoters ?? 0;
        const participationPercent =
          poll.participationPercent ??
          (totalMembers > 0 ? Math.round((totalVoters / totalMembers) * 100) : 0);

        const breakdown: PollOptionBreakdown[] =
          poll.optionBreakdown && poll.optionBreakdown.length > 0
            ? poll.optionBreakdown
            : poll.options.map((opt) => ({
                optionId: opt.id,
                label: opt.label,
                votes: opt.votes,
                percent: totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0,
                voters: [],
              }));

        return (
          <Card key={poll.id} className="flex h-full flex-col p-5 sm:p-6 animate-fade-in-up">
            <div className="flex flex-col gap-3 border-b border-border/70 pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  {groupNames[poll.groupId] ? (
                    <p className="text-xs font-bold uppercase tracking-wider text-accent">
                      {groupNames[poll.groupId]}
                    </p>
                  ) : null}
                  <h3 className="text-lg font-extrabold leading-snug tracking-tight">
                    {poll.question}
                  </h3>
                </div>
                <StatusBadge status={isClosed ? "Closed" : "Active"} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarClock className="h-3.5 w-3.5 text-accent" />
                  {isClosed ? `Ended ${formatDate(poll.expiresAt)}` : `Ends ${formatDate(poll.expiresAt)}`}
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-gradient px-3.5 py-1.5 text-xs sm:text-sm font-extrabold text-white shadow-sm tabular-nums">
                  <Users className="h-3.5 w-3.5" />
                  {totalMembers > 0
                    ? `${totalVoters}/${totalMembers} voted (${participationPercent}%)`
                    : `${totalVotes} total votes`}
                </span>
              </div>
            </div>

            <div className="mt-5 flex-1 space-y-3.5">
              {breakdown.map((option) => (
                <div
                  key={option.optionId}
                  className="rounded-2xl border border-border/70 bg-muted/20 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{option.label}</p>
                      <p className="text-xs font-medium text-muted-foreground">
                        {option.votes} {option.votes === 1 ? "vote" : "votes"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-xl bg-brand-gradient-soft px-3 py-1 text-xl font-black tabular-nums leading-none text-brand-gradient ring-1 ring-accent/25 sm:text-2xl">
                      {option.percent}%
                    </span>
                  </div>

                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-muted/70">
                    <div
                      className={cn(
                        "h-full rounded-full bg-brand-gradient transition-all duration-500",
                        option.percent === 0 && "opacity-0"
                      )}
                      style={{ width: `${option.percent}%` }}
                    />
                  </div>

                  {option.voters.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {option.voters.map((voter) => (
                        <span
                          key={`${option.optionId}-${voter.userId}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-xs font-semibold"
                          title={voter.email || voter.name}
                        >
                          <Avatar className="h-4 w-4">
                            <AvatarFallback className="text-[9px]">
                              {getInitials(voter.name)}
                            </AvatarFallback>
                          </Avatar>
                          <span>{voter.name}</span>
                          <CheckCircle2 className="h-3 w-3 text-accent" />
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
