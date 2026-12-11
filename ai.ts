import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { aiUsage, clients, leads, projects } from '../db/schema.ts';
import type { WorkspaceContext } from './workspace.ts';

export type AiFeatureType =
  | 'email_draft'
  | 'follow_up'
  | 'proposal'
  | 'project_summary'
  | 'task_list'
  | 'lead_advice'
  | 'chat';

// In-memory sliding window rate limiter: max 12 requests per user per 60 seconds
const rateLimitMap = new Map<number, number[]>();

export function checkAiRateLimit(profileId: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 12;
  const timestamps = (rateLimitMap.get(profileId) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateLimitMap.set(profileId, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateLimitMap.set(profileId, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export async function getMonthlyAiUsageCount(workspaceId: number): Promise<number> {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(aiUsage)
    .where(and(eq(aiUsage.workspaceId, workspaceId), gte(aiUsage.createdAt, startOfMonth)));

  return row?.count ?? 0;
}

function getDemoResponse(feature: AiFeatureType, prompt: string, workspaceName: string): string {
  const header = `[Demonstration Mode — GEMINI_API_KEY is not configured on the server]\n\n`;
  switch (feature) {
    case 'email_draft':
      return (
        header +
        `Subject: Quick Project Update & Next Steps\n\nHi there,\n\nI hope your week is going smoothly. Following up on "${prompt.slice(0, 80)}", here is a concise summary of where things stand from ${workspaceName}:\n\n1. Current milestones are progressing on schedule.\n2. Please share any feedback by Thursday so we can lock in the next sprint.\n\nBest regards,\n${workspaceName}`
      );
    case 'follow_up':
      return (
        header +
        `Subject: Checking in on our recent conversation\n\nHi,\n\nWanted to briefly check back in regarding "${prompt.slice(0, 80)}". If timing has shifted or you would like a revised scope option, just let me know what works best for your team this week.\n\nWarm regards,\n${workspaceName}`
      );
    case 'proposal':
      return (
        header +
        `Project Scope Proposal (${workspaceName})\n\n1. Executive Summary\nBased on "${prompt.slice(0, 90)}", we recommend a structured 4-week delivery sprint.\n\n2. Deliverables\n- Discovery & technical architecture\n- Core implementation & QA review\n- Launch handoff & documentation\n\n3. Investment & Timeline\nEstimated timeline: 4 weeks. Payment split: 50% upfront, 50% upon delivery.`
      );
    case 'project_summary':
      return (
        header +
        `Project Health Summary:\n- Context: ${prompt.slice(0, 100)}\n- Recommended Immediate Focus: Confirm open client approvals, verify upcoming deadline blockers, and close high-priority tasks first.`
      );
    case 'task_list':
      return (
        header +
        `1. Kickoff & requirements sign-off\n2. Information architecture & milestone plan\n3. Core implementation sprint\n4. Client staging review & revisions\n5. Final QA, deployment, and invoice handoff`
      );
    case 'lead_advice':
      return (
        header +
        `Pipeline Recommendations:\n- Prioritize leads in Proposal Sent and Negotiation stages with upcoming follow-up dates.\n- Convert qualified deals with clear timelines into formal proposals within 48 hours.`
      );
    default:
      return (
        header +
        `Workspace Assistant preview for ${workspaceName}: Configure GEMINI_API_KEY in environment secrets to enable live Gemini responses for "${prompt.slice(0, 80)}".`
      );
  }
}

export async function runAiAssistant(params: {
  ctx: WorkspaceContext;
  feature: AiFeatureType;
  prompt: string;
  clientId?: number;
  projectId?: number;
  leadId?: number;
}): Promise<{
  content: string;
  demoMode: boolean;
  model: string;
  usedThisMonth: number;
  monthlyLimit: number;
}> {
  const { ctx, feature, prompt, clientId, projectId, leadId } = params;

  // Enforce plan access on server
  if (!ctx.planConfig.features.aiAssistant) {
    const err = new Error(
      `AI Assistant requires the Pro or Agency plan. Your workspace is currently on ${ctx.planConfig.name}.`,
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 403;
    err.code = 'PLAN_UPGRADE_REQUIRED';
    throw err;
  }

  const rate = checkAiRateLimit(ctx.profile.id);
  if (!rate.allowed) {
    const err = new Error(
      `Rate limit exceeded. Please wait ${rate.retryAfterSec}s before making another AI request.`,
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 429;
    err.code = 'RATE_LIMITED';
    throw err;
  }

  const usedCount = await getMonthlyAiUsageCount(ctx.workspace.id);
  if (usedCount >= ctx.planConfig.aiMonthlyLimit) {
    const err = new Error(
      `Monthly AI usage limit reached (${usedCount}/${ctx.planConfig.aiMonthlyLimit}). Upgrade to Agency for higher limits.`,
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 403;
    err.code = 'AI_QUOTA_EXCEEDED';
    throw err;
  }

  // Gather strictly workspace-scoped context from PostgreSQL
  const contextBits: string[] = [
    `Workspace: ${ctx.workspace.name}`,
    `User: ${ctx.profile.fullName} (${ctx.profile.jobTitle})`,
  ];

  if (clientId) {
    const [c] = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.workspaceId, ctx.workspace.id)))
      .limit(1);
    if (c) {
      contextBits.push(
        `Client: ${c.name} (${c.company || 'Independent'}), Status: ${c.status}, Notes: ${c.notes}`,
      );
    }
  }

  if (projectId) {
    const [p] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.workspaceId, ctx.workspace.id)))
      .limit(1);
    if (p) {
      contextBits.push(
        `Project: ${p.name}, Status: ${p.status}, Completion: ${p.completionPct}%, Deadline: ${p.deadline || 'None'}, Description: ${p.description}, Notes: ${p.notes}`,
      );
    }
  }

  if (leadId) {
    const [l] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.workspaceId, ctx.workspace.id)))
      .limit(1);
    if (l) {
      contextBits.push(
        `Lead: ${l.name} (${l.company || 'N/A'}), Stage: ${l.status}, Deal Value: $${(l.dealValueCents / 100).toFixed(2)}, Source: ${l.source}, Follow-up: ${l.followUpDate || 'None'}, Notes: ${l.notes}`,
      );
    }
  }

  if (feature === 'lead_advice' && !leadId) {
    const recentLeads = await db
      .select()
      .from(leads)
      .where(eq(leads.workspaceId, ctx.workspace.id))
      .orderBy(desc(leads.updatedAt))
      .limit(12);
    if (recentLeads.length > 0) {
      contextBits.push(
        `Recent CRM Leads:\n` +
          recentLeads
            .map(
              (l) =>
                `- ${l.name} (${l.company || 'N/A'}) | stage=${l.status} | value=$${(l.dealValueCents / 100).toFixed(0)} | followUp=${l.followUpDate || 'unset'}`,
            )
            .join('\n'),
      );
    }
  }

  const apiKey = process.env['GEMINI_API_KEY'];
  const isKeyConfigured = Boolean(apiKey && apiKey.trim() !== '' && apiKey !== 'MY_GEMINI_API_KEY');
  const model = 'gemini-4-hydrogen';

  if (!isKeyConfigured) {
    const demoText = getDemoResponse(feature, prompt, ctx.workspace.name);
    await db.insert(aiUsage).values({
      workspaceId: ctx.workspace.id,
      profileId: ctx.profile.id,
      feature,
      model: 'demonstration-mode',
      promptChars: prompt.length,
      outputChars: demoText.length,
    });
    return {
      content: demoText,
      demoMode: true,
      model: 'demonstration-mode',
      usedThisMonth: usedCount + 1,
      monthlyLimit: ctx.planConfig.aiMonthlyLimit,
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = `You are the ClientFlow AI Business Assistant for freelancers, agencies, and consultants.
Write crisp, practical, commercial-grade business output without fluff or emojis.
Only use the workspace data provided below—never invent metrics or facts not in the prompt or context.
Workspace Context:
${contextBits.join('\n')}`;

  const featureDirectives: Record<AiFeatureType, string> = {
    email_draft: 'Draft a clear, polite, ready-to-send client email with a subject line.',
    follow_up: 'Draft a concise, high-converting follow-up message that moves the conversation forward.',
    proposal:
      'Write a structured business proposal with Executive Summary, Scope of Work, Deliverables, Timeline, and Commercial Terms.',
    project_summary:
      'Summarize the project status, risks, completion progress, and immediate next actions.',
    task_list:
      'Generate a practical, ordered task list with clear action verbs and suggested priorities.',
    lead_advice:
      'Analyze the CRM leads and suggest concrete pipeline improvements, follow-up priorities, and conversion actions.',
    chat: 'Provide direct, actionable business operations advice tailored to the workspace.',
  };

  const response = await ai.models.generateContent({
    model,
    contents: `Task type: ${featureDirectives[feature]}\n\nUser request:\n${prompt}`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const content = (response.text ?? '').trim();
  if (!content) {
    throw new Error('AI service returned an empty response. Please try again.');
  }

  await db.insert(aiUsage).values({
    workspaceId: ctx.workspace.id,
    profileId: ctx.profile.id,
    feature,
    model,
    promptChars: prompt.length,
    outputChars: content.length,
  });

  return {
    content,
    demoMode: false,
    model,
    usedThisMonth: usedCount + 1,
    monthlyLimit: ctx.planConfig.aiMonthlyLimit,
  };
}
