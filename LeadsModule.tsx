import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '../../lib/firebase.ts';
import { formatCurrency, formatDate } from '../../lib/utils.ts';
import type { Lead, LeadStatus, SessionPayload } from '../../types.ts';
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

const PIPELINE_STAGES: Array<{ id: LeadStatus; label: string }> = [
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'qualified', label: 'Qualified' },
  { id: 'proposal_sent', label: 'Proposal Sent' },
  { id: 'negotiation', label: 'Negotiation' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
];

interface LeadsModuleProps {
  session: SessionPayload;
  autoOpenCreate?: boolean;
  onConsumeAutoCreate?: () => void;
  onUpgradeRequested: () => void;
}

export function LeadsModule({
  session,
  autoOpenCreate,
  onConsumeAutoCreate,
  onUpgradeRequested,
}: LeadsModuleProps) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragLeadId, setDragLeadId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<LeadStatus>('new');
  const [dealValueDollars, setDealValueDollars] = useState('0');
  const [source, setSource] = useState('Inbound');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');

  const currency = session.workspace.currency || 'USD';

  const loadLeads = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/leads', {}, session.workspace.id);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load leads.');
      setLeads(data.leads || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load leads.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeads();
  }, [session.workspace.id]);

  useEffect(() => {
    if (autoOpenCreate) {
      openCreateModal();
      onConsumeAutoCreate?.();
    }
  }, [autoOpenCreate]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setStatus('new');
    setDealValueDollars('2500');
    setSource('Inbound');
    setFollowUpDate('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (lead: Lead) => {
    setEditing(lead);
    setName(lead.name);
    setCompany(lead.company);
    setEmail(lead.email);
    setPhone(lead.phone);
    setStatus(lead.status);
    setDealValueDollars(String(Math.round(lead.dealValueCents / 100)));
    setSource(lead.source);
    setFollowUpDate(lead.followUpDate);
    setNotes(lead.notes);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const dealValueCents = Math.max(0, Math.round(Number(dealValueDollars || 0) * 100));
      const payload = {
        name,
        company,
        email,
        phone,
        status,
        dealValueCents,
        source,
        followUpDate,
        notes,
      };
      const res = await authFetch(
        editing ? `/api/leads/${editing.id}` : '/api/leads',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save lead.');
      toast.success(editing ? 'Lead updated.' : 'Lead added to pipeline.');
      setModalOpen(false);
      await loadLeads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStage = async (leadId: number, nextStatus: LeadStatus) => {
    setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status: nextStatus } : l)));
    try {
      const res = await authFetch(
        `/api/leads/${leadId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Could not update lead stage.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Stage update failed.');
      await loadLeads();
    }
  };

  const handleConvertToClient = async (lead: Lead) => {
    try {
      const res = await authFetch(
        `/api/leads/${lead.id}/convert`,
        { method: 'POST' },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'PLAN_LIMIT_REACHED') {
          toast.error(data.error);
          onUpgradeRequested();
          return;
        }
        throw new Error(data.error || 'Conversion failed.');
      }
      toast.success(`${lead.name} converted to an active client.`);
      await loadLeads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Conversion failed.');
    }
  };

  const handleDelete = async (lead: Lead) => {
    try {
      const res = await authFetch(
        `/api/leads/${lead.id}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Delete failed.');
      toast.success(`Removed lead ${lead.name}.`);
      await loadLeads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const stats = useMemo(() => {
    const open = leads.filter((l) => l.status !== 'won' && l.status !== 'lost');
    const won = leads.filter((l) => l.status === 'won');
    const closed = leads.filter((l) => l.status === 'won' || l.status === 'lost');
    const openValueCents = open.reduce((s, l) => s + l.dealValueCents, 0);
    const wonValueCents = won.reduce((s, l) => s + l.dealValueCents, 0);
    const conversionPct = closed.length > 0 ? Math.round((won.length / closed.length) * 100) : 0;
    return { openCount: open.length, openValueCents, wonValueCents, conversionPct };
  }, [leads]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            CRM Pipeline
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            Open pipeline: <span className="font-mono tabular-nums">{formatCurrency(stats.openValueCents, currency)}</span>
            {' · '}Won: <span className="font-mono tabular-nums">{formatCurrency(stats.wonValueCents, currency)}</span>
            {' · '}Win rate: <span className="font-mono tabular-nums">{stats.conversionPct}%</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] p-1">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-[#151D2B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              Kanban Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#151D2B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              Table View
            </button>
          </div>

          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Add Lead
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] animate-pulse"
            />
          ))}
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-12 text-center">
          <TrendingUp className="h-8 w-8 mx-auto text-slate-400 mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Your CRM pipeline is empty
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Add prospects with deal values, sources, and follow-up dates to track conversion.
          </p>
          <Button size="sm" className="mt-4" onClick={openCreateModal}>
            Create First Lead
          </Button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {PIPELINE_STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.status === stage.id);
            const stageTotal = stageLeads.reduce((s, l) => s + l.dealValueCents, 0);
            return (
              <div
                key={stage.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragLeadId !== null) {
                    handleMoveStage(dragLeadId, stage.id);
                    setDragLeadId(null);
                  }
                }}
                className="w-72 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]/70 p-3 flex flex-col"
              >
                <div className="flex items-center justify-between px-1 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {stage.label}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#94A3B8]">
                      {stageLeads.length} · {formatCurrency(stageTotal, currency)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 flex-1">
                  {stageLeads.map((lead) => (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={() => setDragLeadId(lead.id)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-3.5 space-y-2.5 cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {lead.name}
                          </div>
                          {lead.company && (
                            <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                              {lead.company}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditModal(lead)}
                          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          aria-label={`Edit ${lead.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(lead.dealValueCents, currency)}
                        </span>
                        <span className="text-slate-500 dark:text-[#94A3B8]">{lead.source}</span>
                      </div>

                      {lead.followUpDate && (
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Follow-up: {formatDate(lead.followUpDate)}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <select
                          value={lead.status}
                          onChange={(e) => handleMoveStage(lead.id, e.target.value as LeadStatus)}
                          aria-label={`Stage for ${lead.name}`}
                          className="text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080B12] px-1.5 py-1 text-slate-700 dark:text-slate-300"
                        >
                          {PIPELINE_STAGES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>

                        {!lead.convertedClientId ? (
                          <button
                            type="button"
                            onClick={() => handleConvertToClient(lead)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#3B82F6] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Convert
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                            Client linked
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-[#94A3B8]">
                <th className="px-5 py-3 font-medium">Lead</th>
                <th className="px-5 py-3 font-medium">Stage</th>
                <th className="px-5 py-3 font-medium">Source</th>
                <th className="px-5 py-3 font-medium">Follow-Up</th>
                <th className="px-5 py-3 font-medium text-right">Deal Value</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {leads.map((lead) => (
                <tr key={lead.id}>
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-900 dark:text-white">{lead.name}</div>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      {lead.company || lead.email || '—'}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 capitalize text-xs">
                    {lead.status.replace('_', ' ')}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    {lead.source}
                  </td>
                  <td className="px-5 py-3.5 text-xs tabular-nums">
                    {formatDate(lead.followUpDate)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                    {formatCurrency(lead.dealValueCents, currency)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {!lead.convertedClientId && (
                        <button
                          type="button"
                          onClick={() => handleConvertToClient(lead)}
                          className="text-xs font-medium text-[#3B82F6] hover:underline cursor-pointer"
                        >
                          Convert to Client
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(lead)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(lead)}
                        className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Lead Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Lead' : 'Add CRM Lead'}</DialogTitle>
            <DialogDescription>
              Record deal value, lead source, pipeline stage, and next follow-up date.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="ld-name">Contact Name *</Label>
                <Input
                  id="ld-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Marcus Sterling"
                  required
                />
              </div>
              <div>
                <Label htmlFor="ld-company">Company</Label>
                <Input
                  id="ld-company"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Sterling Logistics"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="ld-email">Email</Label>
                <Input
                  id="ld-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="marcus@sterling.io"
                />
              </div>
              <div>
                <Label htmlFor="ld-phone">Phone</Label>
                <Input
                  id="ld-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 987-1234"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="ld-stage">Pipeline Stage</Label>
                <NativeSelect
                  id="ld-stage"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as LeadStatus)}
                >
                  {PIPELINE_STAGES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="ld-val">Deal Value ({currency})</Label>
                <Input
                  id="ld-val"
                  type="number"
                  min="0"
                  step="1"
                  value={dealValueDollars}
                  onChange={(e) => setDealValueDollars(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="ld-source">Lead Source</Label>
                <NativeSelect
                  id="ld-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="Inbound">Inbound Website</option>
                  <option value="Referral">Client Referral</option>
                  <option value="Outbound">Outbound Outreach</option>
                  <option value="LinkedIn">LinkedIn</option>
                  <option value="Partner">Partner</option>
                  <option value="Direct">Direct</option>
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="ld-follow">Follow-Up Date</Label>
                <Input
                  id="ld-follow"
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="ld-notes">Notes</Label>
              <Textarea
                id="ld-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Requirements, budget range, decision timeline..."
              />
            </div>

            <div className="flex justify-between gap-2 pt-2">
              {editing ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    await handleDelete(editing);
                    setModalOpen(false);
                  }}
                >
                  Delete
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving...' : editing ? 'Save Lead' : 'Create Lead'}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
