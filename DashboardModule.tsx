import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Briefcase,
  FileText,
  Plus,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { formatCurrency, formatDate } from '../../lib/utils.ts';
import type { DashboardData, SessionPayload } from '../../types.ts';
import { Button } from '../ui/button.tsx';

interface DashboardModuleProps {
  session: SessionPayload;
  onNavigateTab: (tab: string, openCreate?: boolean) => void;
}

export function DashboardModule({ session, onNavigateTab }: DashboardModuleProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currency = session.workspace.currency || 'USD';

  useEffect(() => {
    let active = true;
    setLoading(true);
    authFetch('/api/dashboard', {}, session.workspace.id)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to load dashboard.');
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load metrics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session.workspace.id]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-6 text-sm text-red-700 dark:text-red-300">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const m = data.metrics;

  const kpis = [
    {
      label: 'Total Revenue (Collected)',
      value: formatCurrency(m.totalRevenueCents, currency),
      sub: 'Sum of verified recorded payments',
    },
    {
      label: 'Outstanding Invoices',
      value: formatCurrency(m.outstandingInvoicesCents, currency),
      sub: `${m.outstandingInvoicesCount} unpaid or partial invoice(s)`,
    },
    {
      label: 'Total Clients',
      value: String(m.totalClients),
      sub:
        session.planConfig.maxClients === null
          ? 'Unlimited capacity'
          : `Limit: ${session.planConfig.maxClients} on ${session.planConfig.name}`,
    },
    {
      label: 'Active Leads',
      value: String(m.activeLeads),
      sub: `${m.leadConversionRate}% closed-won conversion (${m.wonLeads} won)`,
    },
    {
      label: 'Active Projects',
      value: String(m.activeProjects),
      sub: `${m.completedProjects} completed total`,
    },
    {
      label: 'Completed Projects',
      value: String(m.completedProjects),
      sub: 'Delivered workspace engagements',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Executive Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            Live operational figures calculated directly from {session.workspace.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button size="sm" variant="secondary" onClick={() => onNavigateTab('clients', true)}>
            <UserPlus className="h-3.5 w-3.5" />
            Add Client
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onNavigateTab('leads', true)}>
            <TrendingUp className="h-3.5 w-3.5" />
            Add Lead
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onNavigateTab('projects', true)}>
            <Briefcase className="h-3.5 w-3.5" />
            New Project
          </Button>
          <Button size="sm" onClick={() => onNavigateTab('invoices', true)}>
            <Plus className="h-3.5 w-3.5" />
            New Invoice
          </Button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-5"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              {kpi.label}
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {kpi.value}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-[#94A3B8]">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                6-Month Revenue & Invoicing
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Invoiced totals vs. verified collected payments ({currency})
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.revenueChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="revCollected" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 12 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="invoiced"
                  name="Invoiced ($)"
                  stroke="#64748B"
                  fill="transparent"
                  strokeWidth={1.8}
                />
                <Area
                  type="monotone"
                  dataKey="collected"
                  name="Collected ($)"
                  stroke="#3B82F6"
                  fill="url(#revCollected)"
                  strokeWidth={2.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6">
          <div className="mb-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Lead Pipeline Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Deal counts across the 7 CRM pipeline stages
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.leadStageSummary.map((s) => ({
                  ...s,
                  label: s.stage.replace('_', ' '),
                }))}
                margin={{ top: 8, right: 8, left: -18, bottom: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#94A3B8', fontSize: 10 }}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                />
                <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Leads" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Project Overview + Upcoming Deadlines + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Project Overview */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Project Overview
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('projects')}
              className="text-xs font-medium text-[#3B82F6] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="space-y-3">
            {data.projectOverview.map((row) => (
              <div
                key={row.status}
                className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0"
              >
                <span className="text-sm capitalize text-slate-700 dark:text-slate-300">
                  {row.status.replace('_', ' ')}
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Upcoming Deadlines */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            Upcoming Deadlines & Follow-Ups
          </h2>
          {data.upcomingDeadlines.length === 0 ? (
            <div className="py-8 text-center">
              <FileText className="h-7 w-7 mx-auto text-slate-400 mb-2" />
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                No upcoming project deadlines, invoice due dates, or lead follow-ups scheduled.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.upcomingDeadlines.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      {item.kind.toUpperCase()} · {item.subtitle}
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                    {formatDate(item.date)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activities */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            Recent Activities
          </h2>
          {data.recentActivities.length === 0 ? (
            <div className="py-8 text-center">
              <Users className="h-7 w-7 mx-auto text-slate-400 mb-2" />
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Activity will appear here as you add clients, deals, projects, and invoices.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0"
                >
                  <div className="text-sm text-slate-800 dark:text-slate-200">{act.summary}</div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    {formatDate(act.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
