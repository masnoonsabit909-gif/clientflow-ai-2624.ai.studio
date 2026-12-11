import { and, eq, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { invoices, leads, notifications, projects, tasks } from '../db/schema.ts';

function daysBetween(todayStr: string, targetStr: string): number | null {
  if (!targetStr || !/^\d{4}-\d{2}-\d{2}$/.test(targetStr)) return null;
  const a = new Date(todayStr + 'T00:00:00Z').getTime();
  const b = new Date(targetStr + 'T00:00:00Z').getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

export async function syncWorkspaceReminders(workspaceId: number): Promise<void> {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);

    const existing = await db
      .select({
        type: notifications.type,
        entityType: notifications.entityType,
        entityId: notifications.entityId,
        dueDate: notifications.dueDate,
      })
      .from(notifications)
      .where(eq(notifications.workspaceId, workspaceId));

    const existingKeys = new Set(
      existing.map((n) => `${n.type}:${n.entityType}:${n.entityId}:${n.dueDate}`),
    );

    const toInsert: Array<typeof notifications.$inferInsert> = [];

    // 1. Project Deadlines (within 7 days or overdue)
    const activeProjects = await db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          ne(projects.status, 'completed'),
          ne(projects.status, 'cancelled'),
        ),
      );

    for (const p of activeProjects) {
      const diff = daysBetween(todayStr, p.deadline);
      if (diff !== null && diff <= 7) {
        const key = `deadline:project:${p.id}:${p.deadline}`;
        if (!existingKeys.has(key)) {
          toInsert.push({
            workspaceId,
            type: 'deadline',
            title: diff < 0 ? `Overdue project: ${p.name}` : `Upcoming deadline: ${p.name}`,
            message:
              diff < 0
                ? `Deadline was ${Math.abs(diff)} day(s) ago (${p.deadline}).`
                : diff === 0
                  ? `Project deadline is today (${p.deadline}).`
                  : `Due in ${diff} day(s) on ${p.deadline}.`,
            entityType: 'project',
            entityId: p.id,
            dueDate: p.deadline,
          });
          existingKeys.add(key);
        }
      }
    }

    // 2. Lead Follow-ups (within 3 days or overdue)
    const openLeads = await db
      .select()
      .from(leads)
      .where(
        and(
          eq(leads.workspaceId, workspaceId),
          ne(leads.status, 'won'),
          ne(leads.status, 'lost'),
        ),
      );

    for (const l of openLeads) {
      const diff = daysBetween(todayStr, l.followUpDate);
      if (diff !== null && diff <= 3) {
        const key = `follow_up:lead:${l.id}:${l.followUpDate}`;
        if (!existingKeys.has(key)) {
          toInsert.push({
            workspaceId,
            type: 'follow_up',
            title: `Follow up with ${l.name}`,
            message:
              diff < 0
                ? `Scheduled follow-up (${l.followUpDate}) is overdue.`
                : diff === 0
                  ? `Follow-up scheduled for today (${l.followUpDate}).`
                  : `Follow-up scheduled in ${diff} day(s) (${l.followUpDate}).`,
            entityType: 'lead',
            entityId: l.id,
            dueDate: l.followUpDate,
          });
          existingKeys.add(key);
        }
      }
    }

    // 3. Invoice Due Dates (within 5 days or overdue, excluding paid/void)
    const openInvoices = await db
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.workspaceId, workspaceId),
          ne(invoices.status, 'paid'),
          ne(invoices.status, 'void'),
        ),
      );

    for (const inv of openInvoices) {
      const diff = daysBetween(todayStr, inv.dueDate);
      if (diff !== null && diff <= 5) {
        const key = `invoice_due:invoice:${inv.id}:${inv.dueDate}`;
        if (!existingKeys.has(key)) {
          toInsert.push({
            workspaceId,
            type: 'invoice_due',
            title:
              diff < 0
                ? `Overdue invoice ${inv.invoiceNumber}`
                : `Invoice ${inv.invoiceNumber} due soon`,
            message:
              diff < 0
                ? `Invoice payment was due on ${inv.dueDate}.`
                : diff === 0
                  ? `Invoice is due today (${inv.dueDate}).`
                  : `Due in ${diff} day(s) on ${inv.dueDate}.`,
            entityType: 'invoice',
            entityId: inv.id,
            dueDate: inv.dueDate,
          });
          existingKeys.add(key);
        }
      }
    }

    // 4. Task Due Dates (within 3 days or overdue)
    const openTasks = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), ne(tasks.status, 'done')));

    for (const t of openTasks) {
      const diff = daysBetween(todayStr, t.dueDate);
      if (diff !== null && diff <= 3) {
        const key = `task_due:task:${t.id}:${t.dueDate}`;
        if (!existingKeys.has(key)) {
          toInsert.push({
            workspaceId,
            type: 'task_due',
            title: `Task due: ${t.title}`,
            message:
              diff < 0
                ? `Task due date (${t.dueDate}) has passed.`
                : diff === 0
                  ? `Task is due today (${t.dueDate}).`
                  : `Task is due in ${diff} day(s) (${t.dueDate}).`,
            entityType: 'task',
            entityId: t.id,
            dueDate: t.dueDate,
          });
          existingKeys.add(key);
        }
      }
    }

    if (toInsert.length > 0) {
      await db.insert(notifications).values(toInsert);
    }
  } catch (error) {
    console.error('Reminder sync failed for workspace', workspaceId, error);
  }
}
