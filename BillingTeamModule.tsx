import React, { useEffect, useState } from 'react';
import { Check, Lock, MailCheck, Shield, Trash2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch, resendVerificationEmail } from '../../lib/firebase.ts';
import type { PlanDefinition, PlanId, SessionPayload } from '../../types.ts';
import { Button } from '../ui/button.tsx';
import { Input, Label } from '../ui/input.tsx';
import { NativeSelect } from '../ui/select.tsx';

interface TeamMember {
  id: number;
  role: string;
  status: string;
  invitedEmail: string;
  fullName: string | null;
  email: string | null;
  jobTitle: string | null;
}

interface BillingTeamModuleProps {
  session: SessionPayload;
  onRefreshSession: () => Promise<void>;
}

export function BillingTeamModule({ session, onRefreshSession }: BillingTeamModuleProps) {
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [usage, setUsage] = useState({
    clients: 0,
    projects: 0,
    teamMembers: 1,
    aiUsedThisMonth: 0,
  });
  const [switchingPlan, setSwitchingPlan] = useState<PlanId | null>(null);

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member');
  const [inviting, setInviting] = useState(false);

  // Profile & Workspace Settings
  const [fullName, setFullName] = useState(session.profile.fullName);
  const [jobTitle, setJobTitle] = useState(session.profile.jobTitle);
  const [wsName, setWsName] = useState(session.workspace.name);
  const [wsEmail, setWsEmail] = useState(session.workspace.companyEmail);
  const [wsPhone, setWsPhone] = useState(session.workspace.companyPhone);
  const [wsAddress, setWsAddress] = useState(session.workspace.companyAddress);
  const [wsCurrency, setWsCurrency] = useState(session.workspace.currency || 'USD');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadBillingAndTeam = async () => {
    try {
      const [subRes, teamRes] = await Promise.all([
        authFetch('/api/subscription', {}, session.workspace.id),
        authFetch('/api/team', {}, session.workspace.id),
      ]);
      const [subJson, teamJson] = await Promise.all([subRes.json(), teamRes.json()]);
      if (subRes.ok) {
        setPlans(subJson.plans || []);
        setUsage(subJson.usage || usage);
      }
      if (teamRes.ok) {
        setMembers(teamJson.members || []);
      }
    } catch {
      // handled silently
    }
  };

  useEffect(() => {
    loadBillingAndTeam();
  }, [session.workspace.id, session.subscription.plan]);

  const handleSwitchPlan = async (planId: PlanId) => {
    setSwitchingPlan(planId);
    try {
      const res = await authFetch(
        '/api/subscription/switch-plan',
        { method: 'POST', body: JSON.stringify({ plan: planId }) },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not switch plan.');
      toast.success(`Switched test subscription to ${data.planConfig.name}.`);
      await onRefreshSession();
      await loadBillingAndTeam();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Plan switch failed.');
    } finally {
      setSwitchingPlan(null);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await authFetch(
        '/api/team/invite',
        { method: 'POST', body: JSON.stringify({ email: inviteEmail, role: inviteRole }) },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invite failed.');
      toast.success(`Invited ${inviteEmail}.`);
      setInviteEmail('');
      await loadBillingAndTeam();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invite failed.');
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    try {
      const res = await authFetch(
        `/api/team/${memberId}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove member.');
      toast.success('Team member removed.');
      await loadBillingAndTeam();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove member.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const [meRes, wsRes] = await Promise.all([
        authFetch(
          '/api/me',
          { method: 'PATCH', body: JSON.stringify({ fullName, jobTitle }) },
          session.workspace.id,
        ),
        authFetch(
          '/api/workspace',
          {
            method: 'PATCH',
            body: JSON.stringify({
              name: wsName,
              companyEmail: wsEmail,
              companyPhone: wsPhone,
              companyAddress: wsAddress,
              currency: wsCurrency,
            }),
          },
          session.workspace.id,
        ),
      ]);
      if (!meRes.ok || !wsRes.ok) {
        const err = await wsRes.json().catch(() => ({}));
        throw new Error(err.error || 'Could not save settings.');
      }
      toast.success('Profile and workspace settings updated.');
      await onRefreshSession();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      toast.success('Verification email sent. Check your inbox.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send verification email.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Subscription, Team & Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
          Manage your plan tier, monitor server-enforced limits, configure team seats, and edit workspace details.
        </p>
      </div>

      {/* Test Subscription Notice */}
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/25 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
        <strong>Test Subscription Mode:</strong> Plan upgrades below update live workspace quotas in PostgreSQL using test subscription states. Connect a payment processor before charging customer cards.
      </div>

      {/* Usage Meters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Clients Used',
            val: `${usage.clients} / ${session.planConfig.maxClients ?? '∞'}`,
          },
          {
            label: 'Projects Used',
            val: `${usage.projects} / ${session.planConfig.maxProjects ?? '∞'}`,
          },
          {
            label: 'Team Seats',
            val: `${usage.teamMembers} / ${session.planConfig.maxTeamMembers}`,
          },
          {
            label: 'AI Runs (Month)',
            val: `${usage.aiUsedThisMonth} / ${session.planConfig.aiMonthlyLimit}`,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-4"
          >
            <div className="text-xs text-slate-500 dark:text-[#94A3B8]">{item.label}</div>
            <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {item.val}
            </div>
          </div>
        ))}
      </div>

      {/* Subscription Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((p) => {
          const isCurrent = session.subscription.plan === p.id;
          return (
            <div
              key={p.id}
              className={`rounded-xl border p-6 flex flex-col justify-between bg-white dark:bg-[#151D2B] ${
                isCurrent
                  ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold">{p.name}</h2>
                  {isCurrent && (
                    <span className="text-xs font-medium text-[#3B82F6]">Active Plan</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                  {p.targetAudience}
                </p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-bold tabular-nums">
                    ${p.monthlyPriceUsd}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-[#94A3B8]">/ month</span>
                </div>
                <ul className="mt-5 space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-4">
                  {p.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <Check className="h-3.5 w-3.5 text-[#3B82F6] shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                className="mt-6 w-full"
                variant={isCurrent ? 'outline' : 'default'}
                disabled={isCurrent || switchingPlan === p.id}
                onClick={() => handleSwitchPlan(p.id)}
              >
                {isCurrent
                  ? 'Current Plan'
                  : switchingPlan === p.id
                    ? 'Switching...'
                    : `Switch to ${p.name} (Test Mode)`}
              </Button>
            </div>
          );
        })}
      </div>

      {/* Team Management (Agency Plan) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#3B82F6]" />
              Team Members & Permissions
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Invite team members and assign workspace roles (Agency plan).
            </p>
          </div>
          {!session.planConfig.features.teamPermissions && (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
              <Lock className="h-3.5 w-3.5" />
              Requires Agency plan
            </span>
          )}
        </div>

        {session.planConfig.features.teamPermissions && (
          <form onSubmit={handleInvite} className="flex flex-wrap gap-3">
            <Input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@agency.com"
              className="flex-1 min-w-[220px]"
              required
            />
            <NativeSelect
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as 'admin' | 'member')}
              className="w-36"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </NativeSelect>
            <Button type="submit" disabled={inviting}>
              <UserPlus className="h-4 w-4" />
              {inviting ? 'Inviting...' : 'Invite Member'}
            </Button>
          </form>
        )}

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          {members.map((m) => (
            <div key={m.id} className="py-3 flex items-center justify-between gap-4 text-sm">
              <div>
                <div className="font-medium text-slate-900 dark:text-white">
                  {m.fullName || m.invitedEmail}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  {m.email || m.invitedEmail} · {m.status}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs capitalize font-medium text-[#3B82F6]">{m.role}</span>
                {m.role !== 'owner' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m.id)}
                    className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                    aria-label="Remove member"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Profile & Workspace Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Profile & Company Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Company address and email appear on generated PDF invoices and proposals.
            </p>
          </div>
          {!session.profile.emailVerified && (
            <Button type="button" size="sm" variant="outline" onClick={handleResendVerification}>
              <MailCheck className="h-3.5 w-3.5" />
              Resend Verification Email
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="set-fname">Your Full Name</Label>
            <Input
              id="set-fname"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="set-title">Job Title</Label>
            <Input
              id="set-title"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="set-wname">Workspace / Studio Name</Label>
            <Input
              id="set-wname"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="set-wemail">Company Billing Email</Label>
            <Input
              id="set-wemail"
              type="email"
              value={wsEmail}
              onChange={(e) => setWsEmail(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="set-curr">Default Currency</Label>
            <NativeSelect
              id="set-curr"
              value={wsCurrency}
              onChange={(e) => setWsCurrency(e.target.value)}
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="CAD">CAD ($)</option>
              <option value="AUD">AUD ($)</option>
            </NativeSelect>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="set-wphone">Company Phone</Label>
            <Input
              id="set-wphone"
              value={wsPhone}
              onChange={(e) => setWsPhone(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="set-waddr">Company Address</Label>
            <Input
              id="set-waddr"
              value={wsAddress}
              onChange={(e) => setWsAddress(e.target.value)}
              placeholder="120 Howard St, San Francisco, CA"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={savingSettings}>
            {savingSettings ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </form>
    </div>
  );
}
