import React, { useEffect, useState } from 'react';
import { Download, FileCheck2, Lock, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '../../lib/firebase.ts';
import { exportProposalPdf } from '../../lib/pdf.ts';
import { formatCurrencyExact, formatDate } from '../../lib/utils.ts';
import type { Client, Proposal, SessionPayload } from '../../types.ts';
import { Button } from '../ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import { Input, Label, Textarea } from '../ui/input.tsx';
import { NativeSelect } from '../ui/select.tsx';

interface ProposalsModuleProps {
  session: SessionPayload;
  onUpgradeRequested: () => void;
}

export function ProposalsModule({ session, onUpgradeRequested }: ProposalsModuleProps) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Proposal | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  // Proposal fields
  const [clientId, setClientId] = useState<string>('');
  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [scopeOfWork, setScopeOfWork] = useState('');
  const [pricingDollars, setPricingDollars] = useState('4500');
  const [timeline, setTimeline] = useState('4 weeks across discovery, build, and launch');
  const [termsAndConditions, setTermsAndConditions] = useState(
    '50% deposit upon acceptance, 50% upon final delivery. Valid for 30 days.',
  );
  const [status, setStatus] = useState<Proposal['status']>('draft');

  const currency = session.workspace.currency || 'USD';
  const enabled = session.planConfig.features.proposalGenerator;

  const loadData = async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        authFetch('/api/proposals', {}, session.workspace.id),
        authFetch('/api/clients', {}, session.workspace.id),
      ]);
      const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);
      if (!pRes.ok) throw new Error(pJson.error || 'Failed to load proposals.');
      setProposals(pJson.proposals || []);
      setClients(cJson.clients || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load proposals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [session.workspace.id]);

  const openCreateModal = () => {
    setEditing(null);
    setClientId('');
    setClientName('');
    setClientCompany('');
    setClientEmail('');
    setProjectName('');
    setProjectDescription('');
    setScopeOfWork('');
    setPricingDollars('4500');
    setTimeline('4 weeks across discovery, build, and launch');
    setTermsAndConditions(
      '50% deposit upon acceptance, 50% upon final delivery. Proposal valid for 30 days.',
    );
    setStatus('draft');
    setModalOpen(true);
  };

  const openEditModal = (prop: Proposal) => {
    setEditing(prop);
    setClientId(prop.clientId ? String(prop.clientId) : '');
    setClientName(prop.clientName);
    setClientCompany(prop.clientCompany);
    setClientEmail(prop.clientEmail);
    setProjectName(prop.projectName);
    setProjectDescription(prop.projectDescription);
    setScopeOfWork(prop.scopeOfWork);
    setPricingDollars(String(Math.round(prop.pricingCents / 100)));
    setTimeline(prop.timeline);
    setTermsAndConditions(prop.termsAndConditions);
    setStatus(prop.status);
    setModalOpen(true);
  };

  const handleSelectClient = (idStr: string) => {
    setClientId(idStr);
    const match = clients.find((c) => String(c.id) === idStr);
    if (match) {
      setClientName(match.name);
      setClientCompany(match.company);
      setClientEmail(match.email);
    }
  };

  const handleAiDraftScope = async () => {
    if (!projectName.trim()) {
      toast.error('Enter a project name first so AI can draft the proposal scope.');
      return;
    }
    setAiBusy(true);
    try {
      const res = await authFetch(
        '/api/ai/run',
        {
          method: 'POST',
          body: JSON.stringify({
            feature: 'proposal',
            prompt: `Client: ${clientName || 'Client'} (${clientCompany || 'N/A'}). Project: ${projectName}. Context: ${projectDescription || 'Client engagement'}. Budget: $${pricingDollars}. Timeline: ${timeline}. Write a concise, well-structured Scope of Work and Deliverables section.`,
            clientId: clientId ? Number(clientId) : undefined,
          }),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI draft failed.');
      setScopeOfWork(data.content);
      toast.success(
        data.demoMode
          ? 'Generated in Demonstration Mode (GEMINI_API_KEY not configured).'
          : 'Scope drafted with AI.',
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI draft unavailable.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        clientId: clientId ? Number(clientId) : null,
        clientName,
        clientCompany,
        clientEmail,
        projectName,
        projectDescription,
        scopeOfWork,
        pricingCents: Math.max(0, Math.round(Number(pricingDollars || 0) * 100)),
        timeline,
        termsAndConditions,
        status,
      };
      const res = await authFetch(
        editing ? `/api/proposals/${editing.id}` : '/api/proposals',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'PLAN_UPGRADE_REQUIRED') {
          toast.error(data.error);
          setModalOpen(false);
          onUpgradeRequested();
          return;
        }
        throw new Error(data.error || 'Save failed.');
      }
      toast.success(editing ? 'Proposal updated.' : 'Proposal saved.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (prop: Proposal) => {
    try {
      const res = await authFetch(
        `/api/proposals/${prop.id}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Delete failed.');
      toast.success(`Deleted "${prop.projectName}".`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  if (!enabled) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-10 text-center max-w-xl mx-auto mt-8">
        <Lock className="h-9 w-9 mx-auto text-[#3B82F6] mb-3" />
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
          Proposal Generator Available on Pro & Agency
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#94A3B8]">
          Your workspace is currently on the <strong>{session.planConfig.name}</strong> plan. Switch to Pro ($9/mo test mode) to create, edit, and export PDF client proposals.
        </p>
        <Button className="mt-6" onClick={onUpgradeRequested}>
          Manage Subscription Plan
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Proposal Builder
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            Create editable project proposals with scope, pricing, timelines, and PDF export.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          New Proposal
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="h-40 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] animate-pulse"
            />
          ))}
        </div>
      ) : proposals.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-12 text-center">
          <FileCheck2 className="h-8 w-8 mx-auto text-slate-400 mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            No proposals created yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Build a structured client proposal with scope of work, timeline, and exportable PDF.
          </p>
          <Button size="sm" className="mt-4" onClick={openCreateModal}>
            Create First Proposal
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {proposals.map((prop) => (
            <div
              key={prop.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {prop.projectName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                      For {prop.clientName}
                      {prop.clientCompany ? ` (${prop.clientCompany})` : ''} · Updated{' '}
                      {formatDate(prop.updatedAt)}
                    </p>
                  </div>
                  <span className="capitalize text-xs font-medium text-[#3B82F6]">
                    {prop.status}
                  </span>
                </div>

                {prop.projectDescription && (
                  <p className="mt-3 text-sm text-slate-600 dark:text-[#94A3B8] line-clamp-2">
                    {prop.projectDescription}
                  </p>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="font-mono text-base font-semibold tabular-nums">
                  {formatCurrencyExact(prop.pricingCents, currency)}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => openEditModal(prop)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => exportProposalPdf(prop, session.workspace)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDelete(prop)}
                    className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                    aria-label={`Delete ${prop.projectName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Proposal Editor Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Proposal' : 'New Client Proposal'}</DialogTitle>
            <DialogDescription>
              Edit every section directly or use AI to draft the Scope of Work, then export to PDF.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="pp-client-sel">Link Existing Client (Optional)</Label>
                <NativeSelect
                  id="pp-client-sel"
                  value={clientId}
                  onChange={(e) => handleSelectClient(e.target.value)}
                >
                  <option value="">Manual entry</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.company ? `(${c.company})` : ''}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="pp-status">Status</Label>
                <NativeSelect
                  id="pp-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Proposal['status'])}
                >
                  <option value="draft">Draft</option>
                  <option value="sent">Sent</option>
                  <option value="accepted">Accepted</option>
                  <option value="declined">Declined</option>
                </NativeSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="pp-cname">Client Name *</Label>
                <Input
                  id="pp-cname"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="pp-ccomp">Client Company</Label>
                <Input
                  id="pp-ccomp"
                  value={clientCompany}
                  onChange={(e) => setClientCompany(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pp-cemail">Client Email</Label>
                <Input
                  id="pp-cemail"
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Label htmlFor="pp-pname">Project Name *</Label>
                <Input
                  id="pp-pname"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="E-Commerce Platform Redesign"
                  required
                />
              </div>
              <div>
                <Label htmlFor="pp-price">Pricing ({currency})</Label>
                <Input
                  id="pp-price"
                  type="number"
                  min="0"
                  step="1"
                  value={pricingDollars}
                  onChange={(e) => setPricingDollars(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="pp-desc">Project Description</Label>
              <Textarea
                id="pp-desc"
                rows={2}
                value={projectDescription}
                onChange={(e) => setProjectDescription(e.target.value)}
                placeholder="Goals, business outcomes, and background..."
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor="pp-scope" className="mb-0">
                  Scope of Work
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAiDraftScope}
                  disabled={aiBusy}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#3B82F6]" />
                  {aiBusy ? 'Drafting...' : 'Draft Scope with AI'}
                </Button>
              </div>
              <Textarea
                id="pp-scope"
                rows={5}
                value={scopeOfWork}
                onChange={(e) => setScopeOfWork(e.target.value)}
                placeholder="Deliverables, phases, and exclusions..."
              />
            </div>

            <div>
              <Label htmlFor="pp-timeline">Timeline</Label>
              <Input
                id="pp-timeline"
                value={timeline}
                onChange={(e) => setTimeline(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="pp-terms">Terms & Conditions</Label>
              <Textarea
                id="pp-terms"
                rows={2}
                value={termsAndConditions}
                onChange={(e) => setTermsAndConditions(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Proposal' : 'Create Proposal'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
