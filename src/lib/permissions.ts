export type Role = "owner" | "staff" | "trainer";

const STAFF = [
  "dashboard.view", "members.view", "members.edit", "members.import", "memberships.sell",
  "payments.view", "payments.collect", "attendance.view", "attendance.checkin",
  "renewals.view", "followups.add", "plans.view",
] as const;

const OWNER = [
  "members.archive", "memberships.cancel", "payments.reverse", "collection.view",
  "plans.manage", "settings.manage", "staff.manage", "subscription.view", "audit.view",
] as const;

export type Permission = (typeof STAFF)[number] | (typeof OWNER)[number];

const GRANTS: Record<Role, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([...STAFF, ...OWNER]),
  staff: new Set<Permission>(STAFF),
  // Trainer access starts in Phase 2, when members can be assigned to them.
  trainer: new Set<Permission>(),
};

export function can(role: Role, permission: Permission): boolean {
  return GRANTS[role].has(permission);
}
