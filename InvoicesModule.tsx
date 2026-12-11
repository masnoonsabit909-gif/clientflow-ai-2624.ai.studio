import React, { useEffect, useMemo, useState } from 'react';
import { CreditCard, Download, FileText, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '../../lib/firebase.ts';
import { exportInvoicePdf } from '../../lib/pdf.ts';
import { addDaysIso, formatCurrencyExact, formatDate, todayIso } from '../../lib/utils.ts';
import type { Client, Invoice, Project, SessionPayload } from '../../types.ts';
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

interface InvoicesModuleProps {
  session: SessionPayload;
  autoOpenCreate?: boolean;
  onConsumeAutoCreate?: () => void;
}

interface DraftLine {
  description: string;
  quantity: number;
  unitPriceDollars: string;
}

export function InvoicesModule({
  session,
  autoOpenCreate,
  onConsumeAutoCreate,
}: InvoicesModuleProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);

  // New Invoice Form
  const [clientId, setClientId] = useState<number>(0);
  const [projectId, setProjectId] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invStatus, setInvStatus] = useState<'draft' | 'sent'>('sent');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(15));
  const [paymentTerms, setPaymentTerms] = useState('Net 15');
  const [taxRatePct, setTaxRatePct] = useState('0');
  const [discountDollars, setDiscountDollars] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftLine[]>([
    { description: 'Consulting & Implementation Services', quantity: 1, unitPriceDollars: '1500' },
  ]);

  // Payment Form
  const [payAmountDollars, setPayAmountDollars] = useState('');
  const [payDate, setPayDate] = useState(todayIso());
  const [payMethod, setPayMethod] = useState<'bank_transfer' | 'card' | 'check' | 'cash' | 'other'>(
    'bank_transfer',
  );
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const currency = session.workspace.currency || 'USD';

  const loadAll = async () => {
    setLoading(true);
    try {
      const [iRes, cRes, pRes] = await Promise.all([
        authFetch('/api/invoices', {}, session.workspace.id),
        authFetch('/api/clients', {}, session.workspace.id),
        authFetch('/api/projects', {}, session.workspace.id),
      ]);
      const [iJson, cJson, pJson] = await Promise.all([iRes.json(), cRes.json(), pRes.json()]);
      if (!iRes.ok) throw new Error(iJson.error || 'Failed to load invoices.');
      setInvoices(iJson.invoices || []);
      setClients(cJson.clients || []);
      setProjects(pJson.projects || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load invoices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [session.workspace.id]);

  useEffect(() => {
    if (autoOpenCreate) {
      openCreateModal();
      onConsumeAutoCreate?.();
    }
  }, [autoOpenCreate, clients.length]);

  const openCreateModal = () => {
    setClientId(clients[0]?.id ?? 0);
    setProjectId('');
    setInvoiceNumber('');
    setInvStatus('sent');
    setIssueDate(todayIso());
    setDueDate(addDaysIso(15));
    setPaymentTerms('Net 15');
    setTaxRatePct('0');
    setDiscountDollars('0');
    setNotes('Thank you for your business.');
    setItems([
      { description: 'Consulting & Implementation Services', quantity: 1, unitPriceDollars: '1500' },
    ]);
    setCreateOpen(true);
  };

  const draftTotals = useMemo(() => {
    const subtotalCents = items.reduce(
      (sum, it) => sum + Math.max(1, it.quantity) * Math.max(0, Math.round(Number(it.unitPriceDollars || 0) * 100)),
      0,
    );
    const discountCents = Math.max(0, Math.round(Number(discountDollars || 0) * 100));
    const taxRateBps = Math.max(0, Math.round(Number(taxRatePct || 0) * 100));
    const taxable = Math.max(0, subtotalCents - discountCents);
    const taxCents = Math.round((taxable * taxRateBps) / 10000);
    const totalCents = taxable + taxCents;
    return { subtotalCents, discountCents, taxRateBps, taxCents, totalCents };
  }, [items, discountDollars, taxRatePct]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      toast.error('Please add and select a client first.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        clientId: Number(clientId),
        projectId: projectId ? Number(projectId) : null,
        invoiceNumber: invoiceNumber.trim() || undefined,
        status: invStatus,
        issueDate,
        dueDate,
        paymentTerms,
        taxRateBps: draftTotals.taxRateBps,
        discountCents: draftTotals.discountCents,
        notes,
        items: items.map((it) => ({
          description: it.description.trim() || 'Service Item',
          quantity: Math.max(1, Number(it.quantity) || 1),
          unitPriceCents: Math.max(0, Math.round(Number(it.unitPriceDollars || 0) * 100)),
        })),
      };

      const res = await authFetch(
        '/api/invoices',
        { method: 'POST', body: JSON.stringify(payload) },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create invoice.');
      toast.success(`Invoice ${data.invoice.invoiceNumber} created.`);
      setCreateOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Creation failed.');
    } finally {
      setSaving(false);
    }
  };

  const openRecordPayment = (inv: Invoice) => {
    setPaymentInvoice(inv);
    setPayAmountDollars((inv.balanceDueCents / 100).toFixed(2));
    setPayDate(todayIso());
    setPayMethod('bank_transfer');
    setPayRef('');
    setPayNotes('');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentInvoice) return;
    const amountCents = Math.round(Number(payAmountDollars || 0) * 100);
    if (amountCents <= 0) {
      toast.error('Payment amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch(
        `/api/invoices/${paymentInvoice.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amountCents,
            paymentDate: payDate,
            method: payMethod,
            reference: payRef,
            notes: payNotes,
          }),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record payment.');
      toast.success('Payment recorded and invoice updated.');
      setPaymentInvoice(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (inv: Invoice, status: 'draft' | 'sent' | 'overdue' | 'void') => {
    try {
      const res = await authFetch(
        `/api/invoices/${inv.id}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed.');
      toast.success(`Invoice ${inv.invoiceNumber} marked ${status}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleDeleteInvoice = async (inv: Invoice) => {
    try {
      const res = await authFetch(
        `/api/invoices/${inv.id}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Delete failed.');
      toast.success(`Deleted ${inv.invoiceNumber}.`);
      if (detailInvoice?.id === inv.id) setDetailInvoice(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return invoices;
    return invoices.filter((i) => i.status === statusFilter);
  }, [invoices, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Invoices & Payments
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            Invoices reflect paid status strictly from verified recorded payments.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          New Invoice
        </Button>
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] p-1">
        {['all', 'draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === st
                ? 'bg-white dark:bg-[#151D2B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 rounded bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="h-8 w-8 mx-auto text-slate-400 mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {clients.length === 0 ? 'Add a client before issuing invoices' : 'No invoices yet'}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              Create itemized invoices with taxes, discounts, due dates, and downloadable PDFs.
            </p>
            {clients.length > 0 && (
              <Button size="sm" className="mt-4" onClick={openCreateModal}>
                Create First Invoice
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-[#94A3B8]">
                  <th className="px-5 py-3 font-medium">Invoice #</th>
                  <th className="px-5 py-3 font-medium">Client</th>
                  <th className="px-5 py-3 font-medium">Due Date</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Total</th>
                  <th className="px-5 py-3 font-medium text-right">Balance Due</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-[#111827]/60">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setDetailInvoice(inv)}
                        className="font-mono text-xs font-semibold text-[#3B82F6] hover:underline cursor-pointer"
                      >
                        {inv.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white">
                      {inv.clientName}
                    </td>
                    <td className="px-5 py-3.5 text-xs tabular-nums text-slate-500 dark:text-[#94A3B8]">
                      {formatDate(inv.dueDate)}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-medium capitalize">
                      <span
                        className={
                          inv.status === 'paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : inv.status === 'overdue'
                              ? 'text-red-600 dark:text-red-400'
                              : inv.status === 'partially_paid'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-600 dark:text-[#94A3B8]'
                        }
                      >
                        {inv.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                      {formatCurrencyExact(inv.totalCents, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums font-semibold">
                      {formatCurrencyExact(inv.balanceDueCents, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {inv.status !== 'paid' && inv.status !== 'void' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openRecordPayment(inv)}
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Pay
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => exportInvoicePdf(inv, session.workspace)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleDeleteInvoice(inv)}
                          className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                          aria-label={`Delete ${inv.invoiceNumber}`}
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

      {/* Create Invoice Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Invoice</DialogTitle>
            <DialogDescription>
              Add line items, taxes, discounts, and payment terms. Unique invoice numbers are assigned automatically if left blank.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateInvoice} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="inv-client">Client *</Label>
                <NativeSelect
                  id="inv-client"
                  value={clientId}
                  onChange={(e) => setClientId(Number(e.target.value))}
                  required
                >
                  <option value={0} disabled>
                    Select a client
                  </option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.company ? `(${c.company})` : ''}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="inv-project">Project (Optional)</Label>
                <NativeSelect
                  id="inv-project"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  <option value="">None</option>
                  {projects
                    .filter((p) => !clientId || p.clientId === clientId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </NativeSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="inv-num">Invoice # (Optional)</Label>
                <Input
                  id="inv-num"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Auto (INV-2026-...)"
                />
              </div>
              <div>
                <Label htmlFor="inv-issue">Issue Date</Label>
                <Input
                  id="inv-issue"
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="inv-due">Due Date</Label>
                <Input
                  id="inv-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="inv-terms">Payment Terms</Label>
                <NativeSelect
                  id="inv-terms"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                >
                  <option value="Due on Receipt">Due on Receipt</option>
                  <option value="Net 7">Net 7</option>
                  <option value="Net 15">Net 15</option>
                  <option value="Net 30">Net 30</option>
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="inv-tax">Tax Rate (%)</Label>
                <Input
                  id="inv-tax"
                  type="number"
                  min="0"
                  max="50"
                  step="0.1"
                  value={taxRatePct}
                  onChange={(e) => setTaxRatePct(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="inv-disc">Discount ({currency})</Label>
                <Input
                  id="inv-disc"
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountDollars}
                  onChange={(e) => setDiscountDollars(e.target.value)}
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between">
                <Label className="mb-0">Line Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { description: '', quantity: 1, unitPriceDollars: '0' },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line
                </Button>
              </div>

              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <Input
                      value={item.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row,
                          ),
                        )
                      }
                      placeholder="Service description"
                      required
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                          ),
                        )
                      }
                      required
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.unitPriceDollars}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unitPriceDollars: e.target.value } : row,
                          ),
                        )
                      }
                      required
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                        aria-label="Remove line"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1 text-slate-600 dark:text-[#94A3B8]">
                <div>Subtotal: {formatCurrencyExact(draftTotals.subtotalCents, currency)}</div>
                <div>Discount: -{formatCurrencyExact(draftTotals.discountCents, currency)}</div>
                <div>Tax: {formatCurrencyExact(draftTotals.taxCents, currency)}</div>
              </div>
              <div className="text-right">
                <div className="text-slate-500 dark:text-[#94A3B8]">Invoice Total</div>
                <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrencyExact(draftTotals.totalCents, currency)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="inv-status">Initial Status</Label>
                <NativeSelect
                  id="inv-status"
                  value={invStatus}
                  onChange={(e) => setInvStatus(e.target.value as 'draft' | 'sent')}
                >
                  <option value="sent">Sent</option>
                  <option value="draft">Draft</option>
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="inv-notes">Notes</Label>
                <Input
                  id="inv-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Wire details or thank-you note"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Creating...' : 'Create Invoice'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Payment Modal */}
      <Dialog
        open={Boolean(paymentInvoice)}
        onOpenChange={(open) => !open && setPaymentInvoice(null)}
      >
        <DialogContent>
          {paymentInvoice && (
            <>
              <DialogHeader>
                <DialogTitle>Record Payment · {paymentInvoice.invoiceNumber}</DialogTitle>
                <DialogDescription>
                  Balance due: {formatCurrencyExact(paymentInvoice.balanceDueCents, currency)}. Recording a payment updates invoice status automatically.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleRecordPayment} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="pay-amt">Amount ({currency}) *</Label>
                    <Input
                      id="pay-amt"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={payAmountDollars}
                      onChange={(e) => setPayAmountDollars(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="pay-date">Payment Date *</Label>
                    <Input
                      id="pay-date"
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="pay-method">Method</Label>
                    <NativeSelect
                      id="pay-method"
                      value={payMethod}
                      onChange={(e) =>
                        setPayMethod(
                          e.target.value as
                            | 'bank_transfer'
                            | 'card'
                            | 'check'
                            | 'cash'
                            | 'other',
                        )
                      }
                    >
                      <option value="bank_transfer">Bank Transfer / ACH</option>
                      <option value="card">Card</option>
                      <option value="check">Check</option>
                      <option value="cash">Cash</option>
                      <option value="other">Other</option>
                    </NativeSelect>
                  </div>
                  <div>
                    <Label htmlFor="pay-ref">Reference / Transaction ID</Label>
                    <Input
                      id="pay-ref"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="TXN-99210"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="pay-notes">Payment Notes</Label>
                  <Textarea
                    id="pay-notes"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Optional deposit or installment note..."
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPaymentInvoice(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Recording...' : 'Record Payment'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Invoice Detail & Payment History Modal */}
      <Dialog
        open={Boolean(detailInvoice)}
        onOpenChange={(open) => !open && setDetailInvoice(null)}
      >
        <DialogContent className="max-w-xl">
          {detailInvoice && (
            <>
              <DialogHeader>
                <DialogTitle>{detailInvoice.invoiceNumber}</DialogTitle>
                <DialogDescription>
                  {detailInvoice.clientName} · Issued {formatDate(detailInvoice.issueDate)} · Due{' '}
                  {formatDate(detailInvoice.dueDate)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 text-sm">
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
                  {detailInvoice.items.map((it, idx) => (
                    <div key={idx} className="py-2.5 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-medium">{it.description}</div>
                        <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                          {it.quantity} × {formatCurrencyExact(it.unitPriceCents, currency)}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums">
                        {formatCurrencyExact(it.lineTotalCents, currency)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    Total: {formatCurrencyExact(detailInvoice.totalCents, currency)} · Paid:{' '}
                    {formatCurrencyExact(detailInvoice.paidCents, currency)}
                  </span>
                  <span className="font-mono font-semibold text-sm">
                    Due: {formatCurrencyExact(detailInvoice.balanceDueCents, currency)}
                  </span>
                </div>

                <div>
                  <div className="text-xs font-semibold mb-2">Recorded Payments</div>
                  {detailInvoice.payments.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      No payments recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detailInvoice.payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium capitalize">
                              {p.method.replace('_', ' ')}
                            </span>{' '}
                            · {formatDate(p.paymentDate)}
                            {p.reference ? ` · Ref ${p.reference}` : ''}
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatCurrencyExact(p.amountCents, currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex gap-2">
                    {detailInvoice.status !== 'paid' && detailInvoice.status !== 'void' && (
                      <NativeSelect
                        value={detailInvoice.status}
                        onChange={(e) =>
                          handleStatusChange(
                            detailInvoice,
                            e.target.value as 'draft' | 'sent' | 'overdue' | 'void',
                          )
                        }
                        className="h-9 text-xs w-36"
                      >
                        <option value="draft">Draft</option>
                        <option value="sent">Sent</option>
                        <option value="overdue">Overdue</option>
                        <option value="void">Void</option>
                      </NativeSelect>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {detailInvoice.status !== 'paid' && detailInvoice.status !== 'void' && (
                      <Button
                        size="sm"
                        onClick={() => {
                          const inv = detailInvoice;
                          setDetailInvoice(null);
                          openRecordPayment(inv);
                        }}
                      >
                        Record Payment
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => exportInvoicePdf(detailInvoice, session.workspace)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
