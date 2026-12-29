import { z } from "zod";
import { staffRoles, type Actor } from "@/server/authorization/policy";

export const appwriteId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/);
export const staffProfileSchema = z.object({
  $id: appwriteId,
  authUserId: appwriteId,
  teamId: appwriteId,
  displayName: z.string().min(1).max(120),
  active: z.boolean(),
  timezone: z.string().min(1).max(64),
  operatorEnrolled: z.boolean().nullable().optional(),
});
export type StaffProfile = z.infer<typeof staffProfileSchema>;
export type StaffIdentity = Actor & { teamId: string; displayName: string };
export type AccountFacts = { $id: string; status: boolean; emailVerification: boolean };
export type MembershipFacts = { userId: string; teamId: string; confirm: boolean; roles: string[] };

/** Pure conjunction of trusted facts. Unknown roles cannot create privileges. */
export function establishIdentity(user: AccountFacts, memberships: MembershipFacts[], profile: unknown, staffTeamId: string): StaffIdentity | null {
  if (!user.status || !appwriteId.safeParse(user.$id).success) return null;
  const validMemberships = memberships.filter(member => member.userId === user.$id && member.teamId === staffTeamId && member.confirm === true);
  if (validMemberships.length !== 1) return null;
  const parsed = staffProfileSchema.safeParse(profile);
  if (!parsed.success || !parsed.data.active || parsed.data.$id !== user.$id || parsed.data.authUserId !== user.$id || parsed.data.teamId !== staffTeamId) return null;
  if(!user.emailVerification && parsed.data.operatorEnrolled!==true)return null;
  const roles = staffRoles.filter(role => validMemberships[0].roles.includes(role));
  if (!roles.length) return null;
  return {userId:user.$id, teamId:staffTeamId, active:true, roles, displayName:parsed.data.displayName};
}
