import { Router, type Response } from 'express';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  activityLogs,
  aiUsage,
  clients,
  contactInquiries,
  invoiceItems,
  invoices,
  leads,
  notifications,
  payments,
  profiles,
  projects,
  proposals,
  subscriptions,
  tasks,
  workspaceMembers,
  workspaces,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getMonthlyAiUsageCount, runAiAssistant, type AiFeatureType } from './ai.ts';
import { PLAN_CATALOG, type PlanId } from './plans.ts';
import { syncWorkspaceReminders } from './reminders.ts';
import {
  canAccessWorkspace,
  logActivity,
  syncProfileAndGetContext,
  type WorkspaceContext,
} from './workspace.ts';

export const apiRouter = Router();

function parsePositiveInt(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isInteger(val) && val > 0) return val;
  if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
    const n = Number(val.trim());
    return n > 0 ? n : undefined;
  }
  return undefined;
}

async function resolveCtx(req: AuthRequest): Promise<WorkspaceContext> {
  const headerWs = parsePositiveInt(req.headers['x-workspace-id']);
  return syncProfileAndGetContext(req.user!, headerWs);
}

function handleRouteError(res: Response, error: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, error);
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: error.issues[0]?.message || 'Validation failed.',
      issues: error.issues,
    });
    return;
  }
  const errObj = error as Error & { statusCode?: number; code?: string };
  if (errObj.statusCode && errObj.statusCode >= 400 && errObj.statusCode < 500) {
    res.status(errObj.statusCode).json({
      error: errObj.message,
      code: errObj.code,
    });
    return;
  }
  const message =
    error instanceof Error && error.message ? error.message : fallbackMessage;
  res.status(500).json({ error: message });
}

// ============================================================================
// PUBLIC ROUTES
// ============================================================================

apiRouter.get('/plans', (_req, res) => {
  res.json({ plans: Object.values(PLAN_CATALOG) });
});

apiRouter.post('/contact', async (req, res) => {
  try {
    const body = z
      .object({
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(180),
        company: z.string().trim().max(120).optional().default(''),
        subject: z.string().trim().min(2).max(160),
        message: z.string().trim().min(10).max(4000),
      })
      .parse(req.body);

    const [created] = await db
      .insert(contactInquiries)
      .values(body)
      .returning({ id: contactInquiries.id, createdAt: contactInquiries.createdAt });

    res.status(201).json({
      ok: true,
      inquiryId: created.id,
      message: 'Your inquiry has been recorded. Our team will respond via email.',
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to submit inquiry.');
  }
});

// ============================================================================
// PROTECTED ROUTES (Firebase Auth + Workspace Isolation)
// ============================================================================

apiRouter.use(requireAuth);

// Session, Profile & Workspace Bootstrap
apiRouter.get('/me', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    await syncWorkspaceReminders(ctx.workspace.id);
    const aiUsedThisMonth = await getMonthlyAiUsageCount(ctx.workspace.id);
    res.json({
      profile: ctx.profile,
      workspace: ctx.workspace,
      membership: ctx.membership,
      subscription: ctx.subscription,
      planConfig: ctx.planConfig,
      allWorkspaces: ctx.allWorkspaces,
      aiUsedThisMonth,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load account session.');
  }
});

apiRouter.patch('/me', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const body = z
      .object({
        fullName: z.string().trim().min(1).max(120).optional(),
        jobTitle: z.string().trim().min(1).max(120).optional(),
        activeWorkspaceId: z.number().int().positive().optional(),
      })
      .parse(req.body);

    if (body.activeWorkspaceId !== undefined) {
      const member = await canAccessWorkspace(ctx.profile.id, body.activeWorkspaceId);
      if (!member) {
        res.status(403).json({ error: 'Access denied to target workspace.' });
        return;
      }
    }

    const [updated] = await db
      .update(profiles)
      .set({
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.jobTitle !== undefined ? { jobTitle: body.jobTitle } : {}),
        ...(body.activeWorkspaceId !== undefined
          ? { activeWorkspaceId: body.activeWorkspaceId }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, ctx.profile.id))
      .returning();

    res.json({ profile: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update profile.');
  }
});

apiRouter.patch('/workspace', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    if (ctx.membership.role !== 'owner' && ctx.membership.role !== 'admin') {
      res.status(403).json({ error: 'Only workspace owners or admins can edit workspace settings.' });
      return;
    }
    const body = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        companyEmail: z.string().trim().max(160).optional(),
        companyPhone: z.string().trim().max(60).optional(),
        companyAddress: z.string().trim().max(300).optional(),
        currency: z.enum(['USD', 'EUR', 'GBP', 'CAD', 'AUD']).optional(),
      })
      .parse(req.body);

    const [updated] = await db
      .update(workspaces)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(workspaces.id, ctx.workspace.id))
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'workspace.updated',
      entityType: 'workspace',
      entityId: ctx.workspace.id,
      summary: `Updated workspace settings for "${updated.name}"`,
    });

    res.json({ workspace: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update workspace.');
  }
});

// ============================================================================
// DASHBOARD OVERVIEW (Strictly computed from database records)
// ============================================================================

apiRouter.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const wsId = ctx.workspace.id;

    const [clientRows, leadRows, projectRows, invoiceRows, paymentRows, activityRows] =
      await Promise.all([
        db.select().from(clients).where(eq(clients.workspaceId, wsId)),
        db.select().from(leads).where(eq(leads.workspaceId, wsId)),
        db.select().from(projects).where(eq(projects.workspaceId, wsId)),
        db.select().from(invoices).where(eq(invoices.workspaceId, wsId)),
        db.select().from(payments).where(eq(payments.workspaceId, wsId)),
        db
          .select()
          .from(activityLogs)
          .where(eq(activityLogs.workspaceId, wsId))
          .orderBy(desc(activityLogs.createdAt))
          .limit(10),
      ]);

    const paidByInvoice = new Map<number, number>();
    let totalRevenueCents = 0;
    for (const pay of paymentRows) {
      totalRevenueCents += pay.amountCents;
      paidByInvoice.set(pay.invoiceId, (paidByInvoice.get(pay.invoiceId) ?? 0) + pay.amountCents);
    }

    let outstandingInvoicesCount = 0;
    let outstandingInvoicesCents = 0;
    for (const inv of invoiceRows) {
      if (inv.status === 'void' || inv.status === 'paid') continue;
      const paid = paidByInvoice.get(inv.id) ?? 0;
      const remaining = Math.max(0, inv.totalCents - paid);
      if (remaining > 0) {
        outstandingInvoicesCount += 1;
        outstandingInvoicesCents += remaining;
      }
    }

    const activeLeads = leadRows.filter((l) => l.status !== 'won' && l.status !== 'lost').length;
    const wonLeads = leadRows.filter((l) => l.status === 'won').length;
    const closedLeads = leadRows.filter((l) => l.status === 'won' || l.status === 'lost').length;
    const leadConversionRate = closedLeads > 0 ? Math.round((wonLeads / closedLeads) * 100) : 0;

    const activeProjects = projectRows.filter(
      (p) => p.status === 'active' || p.status === 'planning' || p.status === 'on_hold',
    ).length;
    const completedProjects = projectRows.filter((p) => p.status === 'completed').length;

    // 6-month revenue chart from actual recorded payments + invoiced amounts
    const now = new Date();
    const monthBuckets: Array<{ key: string; label: string; collected: number; invoiced: number }> =
      [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short' });
      monthBuckets.push({ key, label, collected: 0, invoiced: 0 });
    }
    const bucketMap = new Map(monthBuckets.map((b) => [b.key, b]));

    for (const pay of paymentRows) {
      const key = pay.paymentDate.slice(0, 7);
      const bucket = bucketMap.get(key);
      if (bucket) bucket.collected += Math.round(pay.amountCents / 100);
    }
    for (const inv of invoiceRows) {
      if (inv.status === 'void') continue;
      const key = inv.issueDate.slice(0, 7);
      const bucket = bucketMap.get(key);
      if (bucket) bucket.invoiced += Math.round(inv.totalCents / 100);
    }

    const leadStages = [
      'new',
      'contacted',
      'qualified',
      'proposal_sent',
      'negotiation',
      'won',
      'lost',
    ];
    const leadStageSummary = leadStages.map((stage) => {
      const items = leadRows.filter((l) => l.status === stage);
      return {
        stage,
        count: items.length,
        valueUsd: Math.round(items.reduce((acc, item) => acc + item.dealValueCents, 0) / 100),
      };
    });

    const projectStatuses = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
    const projectOverview = projectStatuses.map((status) => ({
      status,
      count: projectRows.filter((p) => p.status === status).length,
    }));

    // Upcoming deadlines (projects + invoices + lead follow-ups)
    const clientNameMap = new Map(clientRows.map((c) => [c.id, c.name]));
    const upcomingDeadlines: Array<{
      id: string;
      kind: 'project' | 'invoice' | 'lead';
      title: string;
      subtitle: string;
      date: string;
      status: string;
    }> = [];

    for (const p of projectRows) {
      if (p.deadline && p.status !== 'completed' && p.status !== 'cancelled') {
        upcomingDeadlines.push({
          id: `project-${p.id}`,
          kind: 'project',
          title: p.name,
          subtitle: clientNameMap.get(p.clientId) ?? 'Client Project',
          date: p.deadline,
          status: p.status,
        });
      }
    }
    for (const inv of invoiceRows) {
      if (inv.dueDate && inv.status !== 'paid' && inv.status !== 'void') {
        upcomingDeadlines.push({
          id: `invoice-${inv.id}`,
          kind: 'invoice',
          title: `Invoice ${inv.invoiceNumber}`,
          subtitle: `$${(inv.totalCents / 100).toFixed(2)} · ${clientNameMap.get(inv.clientId) ?? 'Client'}`,
          date: inv.dueDate,
          status: inv.status,
        });
      }
    }
    for (const l of leadRows) {
      if (l.followUpDate && l.status !== 'won' && l.status !== 'lost') {
        upcomingDeadlines.push({
          id: `lead-${l.id}`,
          kind: 'lead',
          title: `Follow up: ${l.name}`,
          subtitle: l.company || l.source,
          date: l.followUpDate,
          status: l.status,
        });
      }
    }
    upcomingDeadlines.sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      metrics: {
        totalClients: clientRows.length,
        activeLeads,
        totalLeads: leadRows.length,
        wonLeads,
        leadConversionRate,
        activeProjects,
        completedProjects,
        outstandingInvoicesCount,
        outstandingInvoicesCents,
        totalRevenueCents,
      },
      revenueChart: monthBuckets,
      leadStageSummary,
      projectOverview,
      recentActivities: activityRows,
      upcomingDeadlines: upcomingDeadlines.slice(0, 8),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to compute dashboard metrics.');
  }
});

// ============================================================================
// CLIENTS
// ============================================================================

apiRouter.get('/clients', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const wsId = ctx.workspace.id;

    const [clientRows, projectRows, invoiceRows] = await Promise.all([
      db
        .select()
        .from(clients)
        .where(eq(clients.workspaceId, wsId))
        .orderBy(desc(clients.updatedAt)),
      db.select().from(projects).where(eq(projects.workspaceId, wsId)),
      db.select().from(invoices).where(eq(invoices.workspaceId, wsId)),
    ]);

    const enriched = clientRows.map((c) => {
      const cProjects = projectRows.filter((p) => p.clientId === c.id);
      const cInvoices = invoiceRows.filter((i) => i.clientId === c.id && i.status !== 'void');
      const totalProjectValueCents = cProjects.reduce((sum, p) => sum + p.budgetCents, 0);
      const totalInvoicedCents = cInvoices.reduce((sum, i) => sum + i.totalCents, 0);
      return {
        ...c,
        projectCount: cProjects.length,
        totalProjectValueCents,
        totalInvoicedCents,
      };
    });

    res.json({ clients: enriched });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch clients.');
  }
});

apiRouter.post('/clients', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const maxClients = ctx.planConfig.maxClients;
    if (maxClients !== null) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(clients)
        .where(eq(clients.workspaceId, ctx.workspace.id));
      if (count >= maxClients) {
        res.status(403).json({
          error: `${ctx.planConfig.name} plan allows up to ${maxClients} clients. Upgrade your plan to add more.`,
          code: 'PLAN_LIMIT_REACHED',
        });
        return;
      }
    }

    const body = z
      .object({
        name: z.string().trim().min(1).max(160),
        company: z.string().trim().max(160).optional().default(''),
        email: z.string().trim().max(180).optional().default(''),
        phone: z.string().trim().max(60).optional().default(''),
        address: z.string().trim().max(300).optional().default(''),
        notes: z.string().trim().max(4000).optional().default(''),
        status: z.enum(['active', 'inactive', 'prospect']).optional().default('active'),
      })
      .parse(req.body);

    const [created] = await db
      .insert(clients)
      .values({ ...body, workspaceId: ctx.workspace.id })
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'client.created',
      entityType: 'client',
      entityId: created.id,
      summary: `Added client "${created.name}"${created.company ? ` (${created.company})` : ''}`,
    });

    res.status(201).json({ client: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create client.');
  }
});

apiRouter.patch('/clients/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }

    const body = z
      .object({
        name: z.string().trim().min(1).max(160).optional(),
        company: z.string().trim().max(160).optional(),
        email: z.string().trim().max(180).optional(),
        phone: z.string().trim().max(60).optional(),
        address: z.string().trim().max(300).optional(),
        notes: z.string().trim().max(4000).optional(),
        status: z.enum(['active', 'inactive', 'prospect']).optional(),
      })
      .parse(req.body);

    const [updated] = await db
      .update(clients)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(clients.id, id), eq(clients.workspaceId, ctx.workspace.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'client.updated',
      entityType: 'client',
      entityId: updated.id,
      summary: `Updated client profile for "${updated.name}"`,
    });

    res.json({ client: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update client.');
  }
});

apiRouter.delete('/clients/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }

    const [deleted] = await db
      .delete(clients)
      .where(and(eq(clients.id, id), eq(clients.workspaceId, ctx.workspace.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'client.deleted',
      entityType: 'client',
      entityId: deleted.id,
      summary: `Removed client "${deleted.name}"`,
    });

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete client.');
  }
});

// ============================================================================
// LEADS (CRM PIPELINE)
// ============================================================================

const leadStatusEnum = z.enum([
  'new',
  'contacted',
  'qualified',
  'proposal_sent',
  'negotiation',
  'won',
  'lost',
]);

apiRouter.get('/leads', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const rows = await db
      .select()
      .from(leads)
      .where(eq(leads.workspaceId, ctx.workspace.id))
      .orderBy(desc(leads.updatedAt));
    res.json({ leads: rows });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load leads.');
  }
});

apiRouter.post('/leads', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const body = z
      .object({
        name: z.string().trim().min(1).max(160),
        company: z.string().trim().max(160).optional().default(''),
        email: z.string().trim().max(180).optional().default(''),
        phone: z.string().trim().max(60).optional().default(''),
        status: leadStatusEnum.optional().default('new'),
        dealValueCents: z.number().int().min(0).optional().default(0),
        source: z.string().trim().max(80).optional().default('Direct'),
        followUpDate: z.string().trim().max(20).optional().default(''),
        notes: z.string().trim().max(4000).optional().default(''),
      })
      .parse(req.body);

    const [created] = await db
      .insert(leads)
      .values({ ...body, workspaceId: ctx.workspace.id })
      .returning();

    await syncWorkspaceReminders(ctx.workspace.id);
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'lead.created',
      entityType: 'lead',
      entityId: created.id,
      summary: `Added lead "${created.name}" ($${(created.dealValueCents / 100).toFixed(0)})`,
    });

    res.status(201).json({ lead: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create lead.');
  }
});

apiRouter.patch('/leads/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid lead ID.' });
      return;
    }

    const body = z
      .object({
        name: z.string().trim().min(1).max(160).optional(),
        company: z.string().trim().max(160).optional(),
        email: z.string().trim().max(180).optional(),
        phone: z.string().trim().max(60).optional(),
        status: leadStatusEnum.optional(),
        dealValueCents: z.number().int().min(0).optional(),
        source: z.string().trim().max(80).optional(),
        followUpDate: z.string().trim().max(20).optional(),
        notes: z.string().trim().max(4000).optional(),
      })
      .parse(req.body);

    const [updated] = await db
      .update(leads)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(leads.id, id), eq(leads.workspaceId, ctx.workspace.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    await syncWorkspaceReminders(ctx.workspace.id);
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'lead.updated',
      entityType: 'lead',
      entityId: updated.id,
      summary: `Moved lead "${updated.name}" to ${updated.status.replace('_', ' ')}`,
    });

    res.json({ lead: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update lead.');
  }
});

apiRouter.post('/leads/:id/convert', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid lead ID.' });
      return;
    }

    const [lead] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, id), eq(leads.workspaceId, ctx.workspace.id)))
      .limit(1);

    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    if (lead.convertedClientId) {
      const [existingClient] = await db
        .select()
        .from(clients)
        .where(eq(clients.id, lead.convertedClientId))
        .limit(1);
      res.json({ lead, client: existingClient });
      return;
    }

    // Enforce client limit
    const maxClients = ctx.planConfig.maxClients;
    if (maxClients !== null) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(clients)
        .where(eq(clients.workspaceId, ctx.workspace.id));
      if (count >= maxClients) {
        res.status(403).json({
          error: `${ctx.planConfig.name} plan allows up to ${maxClients} clients. Upgrade to convert more leads.`,
          code: 'PLAN_LIMIT_REACHED',
        });
        return;
      }
    }

    const [newClient] = await db
      .insert(clients)
      .values({
        workspaceId: ctx.workspace.id,
        name: lead.name,
        company: lead.company,
        email: lead.email,
        phone: lead.phone,
        notes: lead.notes,
        status: 'active',
      })
      .returning();

    const [updatedLead] = await db
      .update(leads)
      .set({
        status: 'won',
        convertedClientId: newClient.id,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, lead.id))
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'lead.converted',
      entityType: 'client',
      entityId: newClient.id,
      summary: `Converted won lead "${lead.name}" into active client`,
    });

    res.status(201).json({ lead: updatedLead, client: newClient });
  } catch (error) {
    handleRouteError(res, error, 'Failed to convert lead.');
  }
});

apiRouter.delete('/leads/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid lead ID.' });
      return;
    }

    const [deleted] = await db
      .delete(leads)
      .where(and(eq(leads.id, id), eq(leads.workspaceId, ctx.workspace.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete lead.');
  }
});

// ============================================================================
// PROJECTS & TASKS
// ============================================================================

apiRouter.get('/projects', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const wsId = ctx.workspace.id;

    const [projectRows, clientRows, taskRows] = await Promise.all([
      db
        .select()
        .from(projects)
        .where(eq(projects.workspaceId, wsId))
        .orderBy(desc(projects.updatedAt)),
      db.select().from(clients).where(eq(clients.workspaceId, wsId)),
      db.select().from(tasks).where(eq(tasks.workspaceId, wsId)).orderBy(tasks.id),
    ]);

    const clientMap = new Map(clientRows.map((c) => [c.id, c]));
    const enriched = projectRows.map((p) => {
      const pTasks = taskRows.filter((t) => t.projectId === p.id);
      const client = clientMap.get(p.clientId);
      return {
        ...p,
        clientName: client?.name ?? 'Unknown Client',
        clientCompany: client?.company ?? '',
        tasks: pTasks,
      };
    });

    res.json({ projects: enriched });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load projects.');
  }
});

apiRouter.post('/projects', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const maxProjects = ctx.planConfig.maxProjects;
    if (maxProjects !== null) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(projects)
        .where(eq(projects.workspaceId, ctx.workspace.id));
      if (count >= maxProjects) {
        res.status(403).json({
          error: `${ctx.planConfig.name} plan allows up to ${maxProjects} projects. Upgrade to Pro for unlimited projects.`,
          code: 'PLAN_LIMIT_REACHED',
        });
        return;
      }
    }

    const body = z
      .object({
        clientId: z.number().int().positive(),
        name: z.string().trim().min(1).max(180),
        description: z.string().trim().max(4000).optional().default(''),
        status: z
          .enum(['planning', 'active', 'on_hold', 'completed', 'cancelled'])
          .optional()
          .default('active'),
        deadline: z.string().trim().max(20).optional().default(''),
        budgetCents: z.number().int().min(0).optional().default(0),
        completionPct: z.number().int().min(0).max(100).optional().default(0),
        notes: z.string().trim().max(4000).optional().default(''),
      })
      .parse(req.body);

    const [client] = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, body.clientId), eq(clients.workspaceId, ctx.workspace.id)))
      .limit(1);

    if (!client) {
      res.status(400).json({ error: 'Selected client does not belong to this workspace.' });
      return;
    }

    const [created] = await db
      .insert(projects)
      .values({ ...body, workspaceId: ctx.workspace.id })
      .returning();

    await syncWorkspaceReminders(ctx.workspace.id);
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'project.created',
      entityType: 'project',
      entityId: created.id,
      summary: `Created project "${created.name}" for ${client.name}`,
    });

    res.status(201).json({ project: { ...created, clientName: client.name, tasks: [] } });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create project.');
  }
});

apiRouter.patch('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const body = z
      .object({
        clientId: z.number().int().positive().optional(),
        name: z.string().trim().min(1).max(180).optional(),
        description: z.string().trim().max(4000).optional(),
        status: z
          .enum(['planning', 'active', 'on_hold', 'completed', 'cancelled'])
          .optional(),
        deadline: z.string().trim().max(20).optional(),
        budgetCents: z.number().int().min(0).optional(),
        completionPct: z.number().int().min(0).max(100).optional(),
        notes: z.string().trim().max(4000).optional(),
      })
      .parse(req.body);

    if (body.clientId !== undefined) {
      const [c] = await db
        .select()
        .from(clients)
        .where(and(eq(clients.id, body.clientId), eq(clients.workspaceId, ctx.workspace.id)))
        .limit(1);
      if (!c) {
        res.status(400).json({ error: 'Selected client does not belong to this workspace.' });
        return;
      }
    }

    const [updated] = await db
      .update(projects)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.workspaceId, ctx.workspace.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    await syncWorkspaceReminders(ctx.workspace.id);
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'project.updated',
      entityType: 'project',
      entityId: updated.id,
      summary: `Updated project "${updated.name}" (${updated.status}, ${updated.completionPct}%)`,
    });

    res.json({ project: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update project.');
  }
});

apiRouter.delete('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const [deleted] = await db
      .delete(projects)
      .where(and(eq(projects.id, id), eq(projects.workspaceId, ctx.workspace.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete project.');
  }
});

async function recalculateProjectCompletion(workspaceId: number, projectId: number) {
  const projectTasks = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId)));
  if (projectTasks.length === 0) return;
  const doneCount = projectTasks.filter((t) => t.status === 'done').length;
  const pct = Math.round((doneCount / projectTasks.length) * 100);
  await db
    .update(projects)
    .set({ completionPct: pct, updatedAt: new Date() })
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
}

apiRouter.post('/projects/:id/tasks', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const projectId = parsePositiveInt(req.params['id']);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.workspaceId, ctx.workspace.id)))
      .limit(1);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const body = z
      .object({
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(2000).optional().default(''),
        status: z.enum(['todo', 'in_progress', 'done']).optional().default('todo'),
        priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
        dueDate: z.string().trim().max(20).optional().default(''),
      })
      .parse(req.body);

    const [created] = await db
      .insert(tasks)
      .values({
        ...body,
        workspaceId: ctx.workspace.id,
        projectId,
      })
      .returning();

    await recalculateProjectCompletion(ctx.workspace.id, projectId);
    await syncWorkspaceReminders(ctx.workspace.id);

    res.status(201).json({ task: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create task.');
  }
});

apiRouter.patch('/tasks/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const body = z
      .object({
        title: z.string().trim().min(1).max(200).optional(),
        description: z.string().trim().max(2000).optional(),
        status: z.enum(['todo', 'in_progress', 'done']).optional(),
        priority: z.enum(['low', 'medium', 'high']).optional(),
        dueDate: z.string().trim().max(20).optional(),
      })
      .parse(req.body);

    const [updated] = await db
      .update(tasks)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(tasks.id, id), eq(tasks.workspaceId, ctx.workspace.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    await recalculateProjectCompletion(ctx.workspace.id, updated.projectId);
    await syncWorkspaceReminders(ctx.workspace.id);

    res.json({ task: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update task.');
  }
});

apiRouter.delete('/tasks/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const [deleted] = await db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.workspaceId, ctx.workspace.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    await recalculateProjectCompletion(ctx.workspace.id, deleted.projectId);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete task.');
  }
});

// ============================================================================
// INVOICES & PAYMENTS (Strict payment-backed invoice states)
// ============================================================================

const lineItemSchema = z.object({
  description: z.string().trim().min(1).max(240),
  quantity: z.number().int().min(1).max(10000),
  unitPriceCents: z.number().int().min(0),
});

function computeInvoiceTotals(
  items: Array<{ quantity: number; unitPriceCents: number }>,
  taxRateBps: number,
  discountCents: number,
) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + item.quantity * item.unitPriceCents,
    0,
  );
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.round((taxableCents * taxRateBps) / 10000);
  const totalCents = taxableCents + taxCents;
  return { subtotalCents, taxCents, totalCents };
}

apiRouter.get('/invoices', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const wsId = ctx.workspace.id;

    const [invoiceRows, clientRows, paymentRows] = await Promise.all([
      db
        .select()
        .from(invoices)
        .where(eq(invoices.workspaceId, wsId))
        .orderBy(desc(invoices.createdAt)),
      db.select().from(clients).where(eq(clients.workspaceId, wsId)),
      db
        .select()
        .from(payments)
        .where(eq(payments.workspaceId, wsId))
        .orderBy(desc(payments.createdAt)),
    ]);

    const invoiceIds = invoiceRows.map((i) => i.id);
    const itemRows =
      invoiceIds.length > 0
        ? await db
            .select()
            .from(invoiceItems)
            .where(inArray(invoiceItems.invoiceId, invoiceIds))
            .orderBy(invoiceItems.sortOrder)
        : [];

    const clientMap = new Map(clientRows.map((c) => [c.id, c]));
    const enriched = invoiceRows.map((inv) => {
      const items = itemRows.filter((it) => it.invoiceId === inv.id);
      const invPayments = paymentRows.filter((p) => p.invoiceId === inv.id);
      const paidCents = invPayments.reduce((sum, p) => sum + p.amountCents, 0);
      const balanceDueCents = Math.max(0, inv.totalCents - paidCents);
      const client = clientMap.get(inv.clientId);
      return {
        ...inv,
        clientName: client?.name ?? 'Unknown Client',
        clientCompany: client?.company ?? '',
        clientEmail: client?.email ?? '',
        clientAddress: client?.address ?? '',
        items,
        payments: invPayments,
        paidCents,
        balanceDueCents,
      };
    });

    res.json({ invoices: enriched });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load invoices.');
  }
});

apiRouter.post('/invoices', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const body = z
      .object({
        clientId: z.number().int().positive(),
        projectId: z.number().int().positive().nullable().optional(),
        invoiceNumber: z.string().trim().max(40).optional(),
        status: z.enum(['draft', 'sent']).optional().default('draft'),
        issueDate: z.string().trim().min(8).max(20),
        dueDate: z.string().trim().min(8).max(20),
        paymentTerms: z.string().trim().max(80).optional().default('Net 15'),
        taxRateBps: z.number().int().min(0).max(5000).optional().default(0),
        discountCents: z.number().int().min(0).optional().default(0),
        notes: z.string().trim().max(2000).optional().default(''),
        items: z.array(lineItemSchema).min(1),
      })
      .parse(req.body);

    const [client] = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, body.clientId), eq(clients.workspaceId, ctx.workspace.id)))
      .limit(1);

    if (!client) {
      res.status(400).json({ error: 'Selected client does not belong to this workspace.' });
      return;
    }

    // Generate guaranteed unique invoice number if not provided
    let invNumber = body.invoiceNumber?.trim();
    if (!invNumber) {
      const year = new Date().getFullYear();
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(invoices)
        .where(eq(invoices.workspaceId, ctx.workspace.id));
      invNumber = `INV-${year}-${String(count + 1).padStart(4, '0')}`;
      const [collision] = await db
        .select({ id: invoices.id })
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, ctx.workspace.id),
            eq(invoices.invoiceNumber, invNumber),
          ),
        )
        .limit(1);
      if (collision) {
        invNumber = `INV-${year}-${Date.now().toString().slice(-5)}`;
      }
    }

    const { subtotalCents, totalCents } = computeInvoiceTotals(
      body.items,
      body.taxRateBps,
      body.discountCents,
    );

    const [created] = await db
      .insert(invoices)
      .values({
        workspaceId: ctx.workspace.id,
        clientId: body.clientId,
        projectId: body.projectId ?? null,
        invoiceNumber: invNumber,
        status: body.status,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        paymentTerms: body.paymentTerms,
        taxRateBps: body.taxRateBps,
        discountCents: body.discountCents,
        subtotalCents,
        totalCents,
        notes: body.notes,
      })
      .returning();

    const itemValues = body.items.map((it, idx) => ({
      invoiceId: created.id,
      description: it.description,
      quantity: it.quantity,
      unitPriceCents: it.unitPriceCents,
      lineTotalCents: it.quantity * it.unitPriceCents,
      sortOrder: idx,
    }));
    const createdItems = await db.insert(invoiceItems).values(itemValues).returning();

    await syncWorkspaceReminders(ctx.workspace.id);
    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'invoice.created',
      entityType: 'invoice',
      entityId: created.id,
      summary: `Created invoice ${created.invoiceNumber} ($${(created.totalCents / 100).toFixed(2)}) for ${client.name}`,
    });

    res.status(201).json({
      invoice: {
        ...created,
        clientName: client.name,
        items: createdItems,
        payments: [],
        paidCents: 0,
        balanceDueCents: created.totalCents,
      },
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create invoice.');
  }
});

apiRouter.patch('/invoices/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid invoice ID.' });
      return;
    }

    const body = z
      .object({
        status: z.enum(['draft', 'sent', 'overdue', 'void']).optional(),
        dueDate: z.string().trim().min(8).max(20).optional(),
        paymentTerms: z.string().trim().max(80).optional(),
        notes: z.string().trim().max(2000).optional(),
      })
      .parse(req.body);

    const [existing] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, ctx.workspace.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    if (existing.status === 'paid' && body.status && body.status !== 'void') {
      res.status(400).json({
        error: 'Paid invoices with recorded payments cannot be reverted to unpaid status.',
      });
      return;
    }

    const [updated] = await db
      .update(invoices)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, ctx.workspace.id)))
      .returning();

    res.json({ invoice: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update invoice.');
  }
});

apiRouter.post('/invoices/:id/payments', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid invoice ID.' });
      return;
    }

    const body = z
      .object({
        amountCents: z.number().int().positive(),
        paymentDate: z.string().trim().min(8).max(20),
        method: z
          .enum(['bank_transfer', 'card', 'check', 'cash', 'other'])
          .optional()
          .default('bank_transfer'),
        reference: z.string().trim().max(120).optional().default(''),
        notes: z.string().trim().max(1000).optional().default(''),
      })
      .parse(req.body);

    const [inv] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, ctx.workspace.id)))
      .limit(1);

    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    if (inv.status === 'void') {
      res.status(400).json({ error: 'Cannot record payment on a voided invoice.' });
      return;
    }

    const [payment] = await db
      .insert(payments)
      .values({
        workspaceId: ctx.workspace.id,
        invoiceId: inv.id,
        amountCents: body.amountCents,
        paymentDate: body.paymentDate,
        method: body.method,
        reference: body.reference,
        notes: body.notes,
        recordedBy: ctx.profile.id,
      })
      .returning();

    const [{ totalPaid }] = await db
      .select({ totalPaid: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
      .from(payments)
      .where(eq(payments.invoiceId, inv.id));

    const nextStatus =
      totalPaid >= inv.totalCents
        ? 'paid'
        : totalPaid > 0
          ? 'partially_paid'
          : inv.status;

    const [updatedInvoice] = await db
      .update(invoices)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(invoices.id, inv.id))
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'payment.recorded',
      entityType: 'invoice',
      entityId: inv.id,
      summary: `Recorded $${(body.amountCents / 100).toFixed(2)} payment for ${inv.invoiceNumber} (${nextStatus.replace('_', ' ')})`,
    });

    res.status(201).json({ payment, invoice: updatedInvoice, totalPaid });
  } catch (error) {
    handleRouteError(res, error, 'Failed to record payment.');
  }
});

apiRouter.delete('/invoices/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid invoice ID.' });
      return;
    }

    const [deleted] = await db
      .delete(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, ctx.workspace.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete invoice.');
  }
});

// ============================================================================
// PROPOSALS (Pro & Agency plan gated on server)
// ============================================================================

apiRouter.get('/proposals', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const rows = await db
      .select()
      .from(proposals)
      .where(eq(proposals.workspaceId, ctx.workspace.id))
      .orderBy(desc(proposals.updatedAt));
    res.json({ proposals: rows });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch proposals.');
  }
});

apiRouter.post('/proposals', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    if (!ctx.planConfig.features.proposalGenerator) {
      res.status(403).json({
        error: `Proposal Generator requires the Pro or Agency plan. Your workspace is on ${ctx.planConfig.name}.`,
        code: 'PLAN_UPGRADE_REQUIRED',
      });
      return;
    }

    const body = z
      .object({
        clientId: z.number().int().positive().nullable().optional(),
        clientName: z.string().trim().min(1).max(160),
        clientCompany: z.string().trim().max(160).optional().default(''),
        clientEmail: z.string().trim().max(180).optional().default(''),
        projectName: z.string().trim().min(1).max(180),
        projectDescription: z.string().trim().max(5000).optional().default(''),
        scopeOfWork: z.string().trim().max(8000).optional().default(''),
        pricingCents: z.number().int().min(0).optional().default(0),
        timeline: z.string().trim().max(1000).optional().default(''),
        termsAndConditions: z.string().trim().max(5000).optional().default(''),
        status: z.enum(['draft', 'sent', 'accepted', 'declined']).optional().default('draft'),
      })
      .parse(req.body);

    const [created] = await db
      .insert(proposals)
      .values({ ...body, workspaceId: ctx.workspace.id })
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'proposal.created',
      entityType: 'proposal',
      entityId: created.id,
      summary: `Created proposal "${created.projectName}" for ${created.clientName}`,
    });

    res.status(201).json({ proposal: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create proposal.');
  }
});

apiRouter.patch('/proposals/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid proposal ID.' });
      return;
    }

    const body = z
      .object({
        clientName: z.string().trim().min(1).max(160).optional(),
        clientCompany: z.string().trim().max(160).optional(),
        clientEmail: z.string().trim().max(180).optional(),
        projectName: z.string().trim().min(1).max(180).optional(),
        projectDescription: z.string().trim().max(5000).optional(),
        scopeOfWork: z.string().trim().max(8000).optional(),
        pricingCents: z.number().int().min(0).optional(),
        timeline: z.string().trim().max(1000).optional(),
        termsAndConditions: z.string().trim().max(5000).optional(),
        status: z.enum(['draft', 'sent', 'accepted', 'declined']).optional(),
      })
      .parse(req.body);

    const [updated] = await db
      .update(proposals)
      .set({ ...body, updatedAt: new Date() })
      .where(and(eq(proposals.id, id), eq(proposals.workspaceId, ctx.workspace.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Proposal not found.' });
      return;
    }
    res.json({ proposal: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update proposal.');
  }
});

apiRouter.delete('/proposals/:id', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid proposal ID.' });
      return;
    }

    const [deleted] = await db
      .delete(proposals)
      .where(and(eq(proposals.id, id), eq(proposals.workspaceId, ctx.workspace.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Proposal not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete proposal.');
  }
});

// ============================================================================
// NOTIFICATIONS & REMINDERS
// ============================================================================

apiRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    await syncWorkspaceReminders(ctx.workspace.id);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.workspaceId, ctx.workspace.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const unreadCount = rows.filter((r) => !r.isRead).length;
    res.json({ notifications: rows, unreadCount });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load reminders.');
  }
});

apiRouter.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.workspaceId, ctx.workspace.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ notification: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update notification.');
  }
});

apiRouter.post('/notifications/mark-all-read', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.workspaceId, ctx.workspace.id));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to mark notifications read.');
  }
});

// ============================================================================
// AI BUSINESS ASSISTANT
// ============================================================================

apiRouter.get('/ai/usage', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const usedThisMonth = await getMonthlyAiUsageCount(ctx.workspace.id);
    const history = await db
      .select()
      .from(aiUsage)
      .where(eq(aiUsage.workspaceId, ctx.workspace.id))
      .orderBy(desc(aiUsage.createdAt))
      .limit(20);
    const apiKey = process.env['GEMINI_API_KEY'];
    const liveKeyConfigured = Boolean(
      apiKey && apiKey.trim() !== '' && apiKey !== 'MY_GEMINI_API_KEY',
    );
    res.json({
      usedThisMonth,
      monthlyLimit: ctx.planConfig.aiMonthlyLimit,
      enabled: ctx.planConfig.features.aiAssistant,
      liveKeyConfigured,
      history,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load AI usage.');
  }
});

apiRouter.post('/ai/run', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const body = z
      .object({
        feature: z.enum([
          'email_draft',
          'follow_up',
          'proposal',
          'project_summary',
          'task_list',
          'lead_advice',
          'chat',
        ]),
        prompt: z.string().trim().min(3).max(4000),
        clientId: z.number().int().positive().optional(),
        projectId: z.number().int().positive().optional(),
        leadId: z.number().int().positive().optional(),
      })
      .parse(req.body);

    const result = await runAiAssistant({
      ctx,
      feature: body.feature as AiFeatureType,
      prompt: body.prompt,
      clientId: body.clientId,
      projectId: body.projectId,
      leadId: body.leadId,
    });

    res.json(result);
  } catch (error) {
    handleRouteError(res, error, 'AI generation failed.');
  }
});

// ============================================================================
// SUBSCRIPTION MANAGEMENT & TEAM PERMISSIONS
// ============================================================================

apiRouter.get('/subscription', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const wsId = ctx.workspace.id;

    const [[clientCount], [projectCount], [memberCount], aiUsedThisMonth] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(clients).where(eq(clients.workspaceId, wsId)),
      db.select({ count: sql<number>`count(*)::int` }).from(projects).where(eq(projects.workspaceId, wsId)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, wsId)),
      getMonthlyAiUsageCount(wsId),
    ]);

    res.json({
      subscription: ctx.subscription,
      planConfig: ctx.planConfig,
      plans: Object.values(PLAN_CATALOG),
      usage: {
        clients: clientCount?.count ?? 0,
        projects: projectCount?.count ?? 0,
        teamMembers: memberCount?.count ?? 0,
        aiUsedThisMonth,
      },
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to fetch subscription.');
  }
});

apiRouter.post('/subscription/switch-plan', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    if (ctx.membership.role !== 'owner' && ctx.membership.role !== 'admin') {
      res.status(403).json({ error: 'Only workspace owners or admins can change plans.' });
      return;
    }

    const body = z
      .object({
        plan: z.enum(['starter', 'pro', 'agency']),
      })
      .parse(req.body);

    const periodEnd = new Date();
    periodEnd.setDate(periodEnd.getDate() + 30);

    const [updated] = await db
      .update(subscriptions)
      .set({
        plan: body.plan,
        status: 'active',
        billingMode: 'test_mode',
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.workspaceId, ctx.workspace.id))
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'subscription.changed',
      entityType: 'subscription',
      entityId: updated.id,
      summary: `Switched workspace test subscription to ${PLAN_CATALOG[body.plan as PlanId].name} plan`,
    });

    res.json({
      subscription: updated,
      planConfig: PLAN_CATALOG[body.plan as PlanId],
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update subscription plan.');
  }
});

apiRouter.get('/team', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    const members = await db
      .select({
        id: workspaceMembers.id,
        role: workspaceMembers.role,
        status: workspaceMembers.status,
        invitedEmail: workspaceMembers.invitedEmail,
        createdAt: workspaceMembers.createdAt,
        profileId: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        jobTitle: profiles.jobTitle,
      })
      .from(workspaceMembers)
      .leftJoin(profiles, eq(workspaceMembers.profileId, profiles.id))
      .where(eq(workspaceMembers.workspaceId, ctx.workspace.id));

    res.json({
      members,
      teamEnabled: ctx.planConfig.features.teamPermissions,
      maxTeamMembers: ctx.planConfig.maxTeamMembers,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load team members.');
  }
});

apiRouter.post('/team/invite', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    if (!ctx.planConfig.features.teamPermissions) {
      res.status(403).json({
        error: 'Multi-user team permissions require the Agency plan.',
        code: 'PLAN_UPGRADE_REQUIRED',
      });
      return;
    }
    if (ctx.membership.role !== 'owner' && ctx.membership.role !== 'admin') {
      res.status(403).json({ error: 'Only workspace owners or admins can invite members.' });
      return;
    }

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, ctx.workspace.id));
    if (count >= ctx.planConfig.maxTeamMembers) {
      res.status(403).json({
        error: `Team seat limit reached (${ctx.planConfig.maxTeamMembers}).`,
        code: 'PLAN_LIMIT_REACHED',
      });
      return;
    }

    const body = z
      .object({
        email: z.string().trim().email().max(180),
        role: z.enum(['admin', 'member']).default('member'),
      })
      .parse(req.body);

    const normalizedEmail = body.email.toLowerCase();
    const [existingMember] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
          eq(workspaceMembers.invitedEmail, normalizedEmail),
        ),
      )
      .limit(1);

    if (existingMember) {
      res.status(400).json({ error: 'This email is already a member or invited.' });
      return;
    }

    const [matchingProfile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    const [created] = await db
      .insert(workspaceMembers)
      .values({
        workspaceId: ctx.workspace.id,
        profileId: matchingProfile?.id ?? null,
        invitedEmail: normalizedEmail,
        role: body.role,
        status: matchingProfile ? 'active' : 'invited',
      })
      .returning();

    await logActivity({
      workspaceId: ctx.workspace.id,
      actorId: ctx.profile.id,
      action: 'team.invited',
      entityType: 'workspace_member',
      entityId: created.id,
      summary: `Invited ${normalizedEmail} as ${body.role}`,
    });

    res.status(201).json({ member: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to invite team member.');
  }
});

apiRouter.patch('/team/:memberId', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    if (!ctx.planConfig.features.teamPermissions) {
      res.status(403).json({ error: 'Team permissions require the Agency plan.' });
      return;
    }
    if (ctx.membership.role !== 'owner') {
      res.status(403).json({ error: 'Only the workspace owner can modify member roles.' });
      return;
    }
    const memberId = parsePositiveInt(req.params['memberId']);
    if (!memberId) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }
    const body = z.object({ role: z.enum(['admin', 'member']) }).parse(req.body);

    const [target] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, memberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
        ),
      )
      .limit(1);

    if (!target || target.role === 'owner') {
      res.status(400).json({ error: 'Cannot modify the workspace owner role.' });
      return;
    }

    const [updated] = await db
      .update(workspaceMembers)
      .set({ role: body.role })
      .where(eq(workspaceMembers.id, memberId))
      .returning();

    res.json({ member: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update member role.');
  }
});

apiRouter.delete('/team/:memberId', async (req: AuthRequest, res) => {
  try {
    const ctx = await resolveCtx(req);
    if (ctx.membership.role !== 'owner' && ctx.membership.role !== 'admin') {
      res.status(403).json({ error: 'Only workspace owners or admins can remove members.' });
      return;
    }
    const memberId = parsePositiveInt(req.params['memberId']);
    if (!memberId) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }

    const [target] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, memberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
        ),
      )
      .limit(1);

    if (!target || target.role === 'owner') {
      res.status(400).json({ error: 'Cannot remove the workspace owner.' });
      return;
    }

    await db.delete(workspaceMembers).where(eq(workspaceMembers.id, memberId));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to remove team member.');
  }
});
