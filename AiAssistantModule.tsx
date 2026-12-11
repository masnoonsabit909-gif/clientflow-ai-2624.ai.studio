import React, { useEffect, useState } from 'react';
import { Copy, Loader2, Lock, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '../../lib/firebase.ts';
import type { Client, Lead, Project, SessionPayload } from '../../types.ts';
import { Button } from '../ui/button.tsx';
import { Label, Textarea } from '../ui/input.tsx';
import { NativeSelect } from '../ui/select.tsx';

type AiMode =
  | 'email_draft'
  | 'follow_up'
  | 'proposal'
  | 'project_summary'
  | 'task_list'
  | 'lead_advice';

const AI_MODES: Array<{ id: AiMode; label: string; placeholder: string }> = [
  {
    id: 'email_draft',
    label: 'Draft Client Email',
    placeholder: 'e.g., Send a Friday sprint progress update and request design sign-off...',
  },
  {
    id: 'follow_up',
    label: 'Follow-Up Message',
    placeholder: 'e.g., Follow up on the proposal sent last Tuesday with a gentle timeline check...',
  },
  {
    id: 'proposal',
    label: 'Business Proposal',
    placeholder: 'e.g., Draft a 6-week brand & web development proposal for $12,000...',
  },
  {
    id: 'project_summary',
    label: 'Summarize Project',
    placeholder: 'e.g., Summarize current project status, risks, and client next steps...',
  },
  {
    id: 'task_list',
    label: 'Generate Task List',
    placeholder: 'e.g., Break down a SaaS onboarding portal build into milestone tasks...',
  },
  {
    id: 'lead_advice',
    label: 'Lead Pipeline Advice',
    placeholder: 'e.g., Review my open CRM deals and suggest what to prioritize this week...',
  },
];

interface AiAssistantModuleProps {
  session: SessionPayload;
  onUpgradeRequested: () => void;
}

export function AiAssistantModule({ session, onUpgradeRequested }: AiAssistantModuleProps) {
  const [mode, setMode] = useState<AiMode>('email_draft');
  const [prompt, setPrompt] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [leadId, setLeadId] = useState('');

  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);

  const [usedThisMonth, setUsedThisMonth] = useState(session.aiUsedThisMonth);
  const [monthlyLimit, setMonthlyLimit] = useState(session.planConfig.aiMonthlyLimit);
  const [liveKeyConfigured, setLiveKeyConfigured] = useState(true);

  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState('');
  const [lastDemoMode, setLastDemoMode] = useState(false);

  const enabled = session.planConfig.features.aiAssistant;

  useEffect(() => {
    Promise.all([
      authFetch('/api/ai/usage', {}, session.workspace.id).then((r) => r.json()),
      authFetch('/api/clients', {}, session.workspace.id).then((r) => r.json()),
      authFetch('/api/projects', {}, session.workspace.id).then((r) => r.json()),
      authFetch('/api/leads', {}, session.workspace.id).then((r) => r.json()),
    ])
      .then(([u, c, p, l]) => {
        if (typeof u.usedThisMonth === 'number') setUsedThisMonth(u.usedThisMonth);
        if (typeof u.monthlyLimit === 'number') setMonthlyLimit(u.monthlyLimit);
        if (typeof u.liveKeyConfigured === 'boolean') setLiveKeyConfigured(u.liveKeyConfigured);
        setClients(c.clients || []);
        setProjects(p.projects || []);
        setLeads(l.leads || []);
      })
      .catch(() => {});
  }, [session.workspace.id]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setRunning(true);
    try {
      const res = await authFetch(
        '/api/ai/run',
        {
          method: 'POST',
          body: JSON.stringify({
            feature: mode,
            prompt: prompt.trim(),
            clientId: clientId ? Number(clientId) : undefined,
            projectId: projectId ? Number(projectId) : undefined,
            leadId: leadId ? Number(leadId) : undefined,
          }),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'PLAN_UPGRADE_REQUIRED' || data.code === 'AI_QUOTA_EXCEEDED') {
          toast.error(data.error);
          onUpgradeRequested();
          return;
        }
        throw new Error(data.error || 'AI request failed.');
      }
      setOutput(data.content);
      setLastDemoMode(Boolean(data.demoMode));
      setUsedThisMonth(data.usedThisMonth);
      setMonthlyLimit(data.monthlyLimit);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to run AI assistant.');
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    toast.success('Copied to clipboard.');
  };

  if (!enabled) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-10 text-center max-w-xl mx-auto mt-8">
        <Lock className="h-9 w-9 mx-auto text-[#3B82F6] mb-3" />
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
          AI Business Assistant Requires Pro or Agency
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#94A3B8]">
          Your workspace is on the <strong>{session.planConfig.name}</strong> plan. Upgrade to Pro ($9/mo test mode, 100 runs/mo) or Agency ($19/mo test mode, 500 runs/mo) to draft emails, proposals, summaries, and task lists.
        </p>
        <Button className="mt-6" onClick={onUpgradeRequested}>
          Switch Plan in Billing
        </Button>
      </div>
    );
  }

  const currentMode = AI_MODES.find((m) => m.id === mode)!;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Business Assistant
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            Workspace-scoped drafting and operational recommendations.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-[#94A3B8] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 bg-white dark:bg-[#151D2B]">
          Monthly Usage: {usedThisMonth} / {monthlyLimit}
        </div>
      </div>

      {!liveKeyConfigured && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <strong>Demonstration Mode:</strong> No live <code>GEMINI_API_KEY</code> is configured on the server. Responses will be clearly labeled as Demonstration Mode previews.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleRun}
          className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6 space-y-5"
        >
          <div>
            <Label>Assistant Task</Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {AI_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium text-left border transition-colors cursor-pointer ${
                    mode === m.id
                      ? 'border-[#3B82F6] bg-[#3B82F6]/10 text-[#3B82F6]'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="ai-client">Client Context</Label>
              <NativeSelect
                id="ai-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="text-xs h-9"
              >
                <option value="">None</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="ai-proj">Project Context</Label>
              <NativeSelect
                id="ai-proj"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="text-xs h-9"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="ai-lead">Lead Context</Label>
              <NativeSelect
                id="ai-lead"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
                className="text-xs h-9"
              >
                <option value="">None</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div>
            <Label htmlFor="ai-prompt">Instructions *</Label>
            <Textarea
              id="ai-prompt"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={currentMode.placeholder}
              required
            />
          </div>

          <Button type="submit" disabled={running} className="w-full">
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate with AI Assistant
              </>
            )}
          </Button>
        </form>

        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Generated Output
              </h2>
              {lastDemoMode && (
                <span className="text-[11px] text-amber-600 dark:text-amber-400">
                  Demonstration Mode Output
                </span>
              )}
            </div>
            {output && (
              <Button size="sm" variant="outline" onClick={handleCopy}>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
            )}
          </div>

          {output ? (
            <div className="flex-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {output}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-center py-12 text-xs text-slate-500 dark:text-[#94A3B8]">
              Select a workflow on the left, attach optional client/project/lead context, and generate ready-to-use business copy.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
