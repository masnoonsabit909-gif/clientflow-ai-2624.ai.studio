import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activityLogs,
  profiles,
  subscriptions,
  workspaceMembers,
  workspaces,
} from '../db/schema.ts';
import { getPlanConfig, type PlanDefinition } from './plans.ts';

export interface WorkspaceContext {
  profile: typeof profiles.$inferSelect;
  workspace: typeof workspaces.$inferSelect;
  membership: typeof workspaceMembers.$inferSelect;
  subscription: typeof subscriptions.$inferSelect;
  planConfig: PlanDefinition;
  allWorkspaces: Array<{
    id: number;
    name: string;
    slug: string;
    role: string;
    plan: string;
  }>;
}

function makeSlug(seed: string): string {
  const base = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'workspace';
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base}-${suffix}`;
}

export async function syncProfileAndGetContext(
  decoded: DecodedIdToken,
  requestedWorkspaceId?: number,
): Promise<WorkspaceContext> {
  try {
    const uid = decoded.uid;
    const email = (decoded.email ?? '').toLowerCase();
    const displayName =
      (typeof decoded.name === 'string' && decoded.name.trim()) ||
      (email ? email.split('@')[0] : 'Workspace Owner');
    const avatarUrl = typeof decoded.picture === 'string' ? decoded.picture : '';
    const emailVerified = Boolean(decoded.email_verified);

    // Atomic upsert of profile
    const [existingProfile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, uid))
      .limit(1);

    let profile: typeof profiles.$inferSelect;
    if (!existingProfile) {
      const inserted = await db
        .insert(profiles)
        .values({
          uid,
          email,
          fullName: displayName,
          avatarUrl,
          emailVerified,
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: {
            email,
            emailVerified,
            updatedAt: new Date(),
          },
        })
        .returning();
      profile = inserted[0];
    } else {
      const updated = await db
        .update(profiles)
        .set({
          email: email || existingProfile.email,
          emailVerified: emailVerified || existingProfile.emailVerified,
          avatarUrl: existingProfile.avatarUrl || avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existingProfile.id))
        .returning();
      profile = updated[0];
    }

    // Activate any pending workspace invitations matching this email
    if (email) {
      await db
        .update(workspaceMembers)
        .set({
          profileId: profile.id,
          status: 'active',
        })
        .where(
          and(
            eq(workspaceMembers.invitedEmail, email),
            eq(workspaceMembers.status, 'invited'),
          ),
        );
    }

    // Load active memberships
    let memberships = await db
      .select({
        membership: workspaceMembers,
        workspace: workspaces,
        subscription: subscriptions,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .leftJoin(subscriptions, eq(subscriptions.workspaceId, workspaces.id))
      .where(
        and(
          eq(workspaceMembers.profileId, profile.id),
          eq(workspaceMembers.status, 'active'),
        ),
      );

    // Bootstrap first workspace if user doesn't have one yet
    if (memberships.length === 0) {
      const wsName = `${displayName}'s Studio`;
      const [createdWs] = await db
        .insert(workspaces)
        .values({
          name: wsName,
          slug: makeSlug(wsName),
          ownerId: profile.id,
          companyEmail: email,
        })
        .returning();

      const [createdMembership] = await db
        .insert(workspaceMembers)
        .values({
          workspaceId: createdWs.id,
          profileId: profile.id,
          invitedEmail: email,
          role: 'owner',
          status: 'active',
        })
        .returning();

      const periodEnd = new Date();
      periodEnd.setDate(periodEnd.getDate() + 30);

      const [createdSub] = await db
        .insert(subscriptions)
        .values({
          workspaceId: createdWs.id,
          plan: 'starter',
          status: 'active',
          billingMode: 'test_mode',
          currentPeriodEnd: periodEnd,
        })
        .returning();

      const [updatedProfile] = await db
        .update(profiles)
        .set({ activeWorkspaceId: createdWs.id, updatedAt: new Date() })
        .where(eq(profiles.id, profile.id))
        .returning();

      profile = updatedProfile;

      await db.insert(activityLogs).values({
        workspaceId: createdWs.id,
        actorId: profile.id,
        action: 'workspace.created',
        entityType: 'workspace',
        entityId: createdWs.id,
        summary: `Initialized workspace "${createdWs.name}" on Starter plan`,
      });

      memberships = [
        {
          membership: createdMembership,
          workspace: createdWs,
          subscription: createdSub,
        },
      ];
    }

    // Select target workspace strictly from user's verified memberships
    const targetId = requestedWorkspaceId ?? profile.activeWorkspaceId;
    const selected =
      memberships.find((m) => m.workspace.id === targetId) ?? memberships[0];

    // Ensure subscription row exists if missing
    let sub = selected.subscription;
    if (!sub) {
      const periodEnd = new Date();
      periodEnd.setDate(periodEnd.getDate() + 30);
      const [createdSub] = await db
        .insert(subscriptions)
        .values({
          workspaceId: selected.workspace.id,
          plan: 'starter',
          status: 'active',
          billingMode: 'test_mode',
          currentPeriodEnd: periodEnd,
        })
        .returning();
      sub = createdSub;
    }

    if (profile.activeWorkspaceId !== selected.workspace.id) {
      const [updated] = await db
        .update(profiles)
        .set({ activeWorkspaceId: selected.workspace.id, updatedAt: new Date() })
        .where(eq(profiles.id, profile.id))
        .returning();
      profile = updated;
    }

    return {
      profile,
      workspace: selected.workspace,
      membership: selected.membership,
      subscription: sub,
      planConfig: getPlanConfig(sub.plan),
      allWorkspaces: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        role: m.membership.role,
        plan: m.subscription?.plan ?? 'starter',
      })),
    };
  } catch (error) {
    console.error('Failed to resolve workspace context:', error);
    throw new Error('Unable to load workspace session.', { cause: error });
  }
}

export async function logActivity(params: {
  workspaceId: number;
  actorId: number;
  action: string;
  entityType: string;
  entityId?: number;
  summary: string;
}) {
  try {
    await db.insert(activityLogs).values({
      workspaceId: params.workspaceId,
      actorId: params.actorId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      summary: params.summary,
    });
  } catch (error) {
    console.error('Activity log write failed:', error);
  }
}

export async function canAccessWorkspace(profileId: number, workspaceId: number) {
  const rows = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.profileId, profileId),
        or(
          eq(workspaceMembers.status, 'active'),
        ),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}
