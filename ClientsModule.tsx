import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '../../lib/firebase.ts';
import { formatCurrency } from '../../lib/utils.ts';
import type { Client, SessionPayload } from '../../types.ts';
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

interface ClientsModuleProps {
  session: SessionPayload;
  autoOpenCreate?: boolean;
  onConsumeAutoCreate?: () => void;
  onUpgradeRequested: () => void;
}

export function ClientsModule({
  session,
  autoOpenCreate,
  onConsumeAutoCreate,
  onUpgradeRequested,
}: ClientsModuleProps) {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'prospect' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<Client | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'active' | 'prospect' | 'inactive'>('active');

  const currency = session.workspace.currency || 'USD';

  const loadClients = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/clients', {}, session.workspace.id);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load clients.');
      setClients(data.clients || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load clients.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClients();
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
    setAddress('');
    setNotes('');
    setStatus('active');
    setModalOpen(true);
  };

  const openEditModal = (client: Client) => {
    setEditing(client);
    setName(client.name);
    setCompany(client.company);
    setEmail(client.email);
    setPhone(client.phone);
    setAddress(client.address);
    setNotes(client.notes);
    setStatus(client.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name, company, email, phone, address, notes, status };
      const res = await authFetch(
        editing ? `/api/clients/${editing.id}` : '/api/clients',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'PLAN_LIMIT_REACHED') {
          toast.error(data.error);
          setModalOpen(false);
          onUpgradeRequested();
          return;
        }
        throw new Error(data.error || 'Failed to save client.');
      }
      toast.success(editing ? 'Client updated.' : 'Client added.');
      setModalOpen(false);
      await loadClients();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (client: Client) => {
    try {
      const res = await authFetch(
        `/api/clients/${client.id}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');
      toast.success(`Removed ${client.name}.`);
      if (selectedProfile?.id === client.id) setSelectedProfile(null);
      await loadClients();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete client.');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Clients
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            {clients.length} client(s)
            {session.planConfig.maxClients !== null
              ? ` · ${session.planConfig.maxClients} max on ${session.planConfig.name}`
              : ' · Unlimited'}
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Add Client
        </Button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, company, or email..."
            className="pl-9"
          />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] p-1">
          {(['all', 'active', 'prospect', 'inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#151D2B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Client Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 rounded bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="h-8 w-8 mx-auto text-slate-400 mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {clients.length === 0 ? 'No clients yet' : 'No matching clients'}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              {clients.length === 0
                ? 'Add your first client to link projects, proposals, and invoices.'
                : 'Try adjusting your search or status filter.'}
            </p>
            {clients.length === 0 && (
              <Button size="sm" className="mt-4" onClick={openCreateModal}>
                Add First Client
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-[#94A3B8]">
                  <th className="px-5 py-3 font-medium">Client</th>
                  <th className="px-5 py-3 font-medium">Company</th>
                  <th className="px-5 py-3 font-medium">Contact</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Total Project Value</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((client) => (
                  <tr
                    key={client.id}
                    className="hover:bg-slate-50 dark:hover:bg-[#111827]/70 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(client)}
                        className="font-medium text-slate-900 dark:text-white hover:text-[#3B82F6] text-left cursor-pointer"
                      >
                        {client.name}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-[#94A3B8]">
                      {client.company || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                      <div>{client.email || '—'}</div>
                      {client.phone && <div className="mt-0.5">{client.phone}</div>}
                    </td>
                    <td className="px-5 py-3.5 capitalize text-xs font-medium">
                      <span
                        className={
                          client.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : client.status === 'prospect'
                              ? 'text-[#3B82F6]'
                              : 'text-slate-500 dark:text-[#94A3B8]'
                        }
                      >
                        {client.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(client.totalProjectValueCents || 0, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(client)}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          aria-label={`Edit ${client.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(client)}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 cursor-pointer"
                          aria-label={`Delete ${client.name}`}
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
      </div>

      {/* Add / Edit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Client' : 'Add New Client'}</DialogTitle>
            <DialogDescription>
              Store client contact information, billing address, and status.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cl-name">Client Name *</Label>
                <Input
                  id="cl-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Elena Vance"
                  required
                />
              </div>
              <div>
                <Label htmlFor="cl-company">Company</Label>
                <Input
                  id="cl-company"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Vance Architecture"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cl-email">Email</Label>
                <Input
                  id="cl-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="elena@vance.co"
                />
              </div>
              <div>
                <Label htmlFor="cl-phone">Phone</Label>
                <Input
                  id="cl-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 234-5678"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cl-status">Status</Label>
                <NativeSelect
                  id="cl-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as 'active' | 'prospect' | 'inactive')
                  }
                >
                  <option value="active">Active</option>
                  <option value="prospect">Prospect</option>
                  <option value="inactive">Inactive</option>
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="cl-address">Address</Label>
                <Input
                  id="cl-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="450 Market St, San Francisco, CA"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="cl-notes">Notes</Label>
              <Textarea
                id="cl-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Billing preferences, retainer cadence, key stakeholders..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Client'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Client Profile Modal */}
      <Dialog
        open={Boolean(selectedProfile)}
        onOpenChange={(open) => !open && setSelectedProfile(null)}
      >
        <DialogContent>
          {selectedProfile && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedProfile.name}</DialogTitle>
                <DialogDescription>
                  {selectedProfile.company || 'Independent Client'} · Status:{' '}
                  <span className="capitalize">{selectedProfile.status}</span>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12] p-4">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Total Project Value
                    </div>
                    <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                      {formatCurrency(selectedProfile.totalProjectValueCents || 0, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Projects</div>
                    <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                      {selectedProfile.projectCount ?? 0}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-[#94A3B8]">Email:</span>{' '}
                    <span>{selectedProfile.email || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-[#94A3B8]">Phone:</span>{' '}
                    <span>{selectedProfile.phone || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-[#94A3B8]">Address:</span>{' '}
                    <span>{selectedProfile.address || '—'}</span>
                  </div>
                </div>

                {selectedProfile.notes && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-500 dark:text-[#94A3B8] mb-1">
                      Notes
                    </div>
                    <p className="text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                      {selectedProfile.notes}
                    </p>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      const c = selectedProfile;
                      setSelectedProfile(null);
                      openEditModal(c);
                    }}
                  >
                    Edit Client
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
