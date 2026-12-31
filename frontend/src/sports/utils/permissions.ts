import type { FeatureToggles, GroupRolePermissions, SportsGroup } from "@/types/sports";

interface UserLike {
  id?: string;
  _id?: string;
  email?: string;
  role?: string;
}

interface MemberLike {
  id?: string;
  userId?: string;
  user_id?: string;
  email?: string;
  role?: string;
}

export const DEFAULT_FEATURE_TOGGLES: FeatureToggles = {
  events: true,
  polls: true,
  payments: true,
  files: true,
  chat: true,
  attendance: true,
  pcma: true,
};

export const DEFAULT_ROLE_PERMISSIONS: GroupRolePermissions = {
  member: { ...DEFAULT_FEATURE_TOGGLES },
  coach: { ...DEFAULT_FEATURE_TOGGLES },
  treasurer: { ...DEFAULT_FEATURE_TOGGLES },
  admin: { ...DEFAULT_FEATURE_TOGGLES },
};

export function canAccessFeature(
  group: SportsGroup | null | undefined,
  role: string | null | undefined,
  feature: keyof FeatureToggles
): boolean {
  if (!group || !role) return true;

  const normalizedRole = role.toLowerCase().trim();
  // Owner always has full access to all features
  if (normalizedRole === "owner") return true;

  // Retrieve permissions handling both camelCase (from axios deepCamel) and snake_case
  const groupRecord = group as SportsGroup & {
    rolePermissions?: GroupRolePermissions;
    role_permissions?: GroupRolePermissions;
  };
  const permissions: GroupRolePermissions | undefined =
    groupRecord.rolePermissions || groupRecord.role_permissions;

  if (!permissions) {
    return true;
  }

  const roleConfig = permissions[normalizedRole as keyof GroupRolePermissions];
  if (!roleConfig) {
    return true;
  }

  return roleConfig[feature] !== false;
}

function _isGroupCreator(group: SportsGroup, currentUser: UserLike | null | undefined): boolean {
  const currentUserId = currentUser?.id || currentUser?._id;
  if (!currentUserId) return false;
  return group.createdBy === currentUserId || group.created_by === currentUserId;
}

function _findUserMember(group: SportsGroup, currentUser: UserLike | null | undefined): MemberLike | undefined {
  const currentUserId = currentUser?.id || currentUser?._id;
  const currentUserEmail = currentUser?.email?.toLowerCase().trim();

  return (group.members as MemberLike[] | undefined ?? []).find((m) => {
    if (m.userId && currentUserId && m.userId === currentUserId) return true;
    if (m.user_id && currentUserId && m.user_id === currentUserId) return true;
    if (m.id && currentUserId && m.id === currentUserId) return true;
    if (m.email && currentUserEmail && m.email.toLowerCase().trim() === currentUserEmail) return true;
    return false;
  });
}

export function getUserRoleInGroup(group: SportsGroup, currentUser: UserLike | null | undefined): string {
  if (!currentUser) return "member";
  if (_isGroupCreator(group, currentUser)) return "owner";

  const member = _findUserMember(group, currentUser);
  if (member?.role) {
    return member.role.toLowerCase().trim();
  }

  return "member";
}

const ROLE_PRIORITY: Record<string, number> = {
  owner: 5,
  admin: 4,
  coach: 3,
  treasurer: 2,
  member: 1,
};

const SPECIALIZED_PLATFORM_ROLES = new Set([
  "sports_venue_owner",
  "venue_owner",
  "doctor",
  "admin",
  "super_admin",
]);

/** Resolve the sidebar display role for a Sports user from their active group memberships. */
export function getEffectiveSportsGroupRole(
  groups: SportsGroup[],
  currentUser: UserLike | null | undefined,
  activeGroupId?: string | null
): string | null {
  if (!currentUser) return null;
  const platformRole = String(currentUser.role || "").toLowerCase().trim();
  if (SPECIALIZED_PLATFORM_ROLES.has(platformRole)) {
    return null;
  }

  const userGroups = groups.filter(
    (g) => _isGroupCreator(g, currentUser) || Boolean(_findUserMember(g, currentUser))
  );
  if (userGroups.length === 0) return null;

  if (activeGroupId) {
    const activeGroup = userGroups.find((g) => g.id === activeGroupId);
    if (activeGroup) {
      return getUserRoleInGroup(activeGroup, currentUser);
    }
  }

  let bestRole = getUserRoleInGroup(userGroups[0], currentUser);
  let bestScore = ROLE_PRIORITY[bestRole] ?? 0;

  for (let i = 1; i < userGroups.length; i += 1) {
    const candidate = getUserRoleInGroup(userGroups[i], currentUser);
    const score = ROLE_PRIORITY[candidate] ?? 0;
    if (score > bestScore) {
      bestRole = candidate;
      bestScore = score;
    }
  }

  return bestRole;
}

export function canUserAccessFeatureInGroups(
  groups: SportsGroup[],
  currentUser: UserLike | null | undefined,
  feature: keyof FeatureToggles
): boolean {
  if (!currentUser) return true;
  if (currentUser.role === "admin" || currentUser.role === "member") return true;

  const memberGroups = groups.filter((g) => {
    if (currentUser.role === "player" && (g.createdBy === currentUser.id || g.created_by === currentUser.id)) {
      return false;
    }
    return true;
  });
  const activeGroups = memberGroups.length > 0 ? memberGroups : groups;
  if (activeGroups.length === 0) return true;

  return activeGroups.some((g) => canAccessFeature(g, getUserRoleInGroup(g, currentUser), feature));
}
