import React, { useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  CheckCheck,
  CreditCard,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { authFetch, logOut } from '../../lib/firebase.ts';
import { formatDate } from '../../lib/utils.ts';
import type { AppNotification, SessionPayload } from '../../types.ts';
import { Logo } from '../Logo.tsx';
import { Button } from '../ui/button.tsx';
import { AiAssistantModule } from './AiAssistantModule.tsx';
import { BillingTeamModule } from './BillingTeamModule.tsx';
import { ClientsModule } from './ClientsModule.tsx';
import { DashboardModule } from './DashboardModule.tsx';
import { InvoicesModule } from './InvoicesModule.tsx';
import { LeadsModule } from './LeadsModule.tsx';
import { ProjectsModule } from './ProjectsModule.tsx';
import { ProposalsModule } from './ProposalsModule.tsx';

export type AppTab =
  | 'dashboard'
  | 'clients'
  | 'leads'
  | 'projects'
  | 'invoices'
  | 'proposals'
  | 'ai'
  | 'billing';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'leads', label: 'CRM Leads', icon: TrendingUp },
  { id: 'projects', label: 'Projects', icon: Briefcase },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'proposals', label: 'Proposals', icon: FileCheck2 },
  { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  { id: 'billing', label: 'Billing & Team', icon: CreditCard },
];

interface WorkspaceShellProps {
  session: SessionPayload;
  isDark: boolean;
  onToggleTheme: () => void;
  onRefreshSession: (workspaceId?: number) => Promise<void>;
  onNavigatePublic: (route: string) => void;
}

export function WorkspaceShell({
  session,
  isDark,
  onToggleTheme,
  onRefreshSession,
  onNavigatePublic,
}: WorkspaceShellProps) {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [autoOpenCreate, setAutoOpenCreate] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = async () => {
    try {
      const res = await authFetch('/api/notifications', {}, session.workspace.id);
      const data = await res.json();
      if (res.ok) {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      }
    } catch {
      // handled silently
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [session.workspace.id, activeTab]);

  const handleMarkRead = async (id: number) => {
    try {
      await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }, session.workspace.id);
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await authFetch(
        '/api/notifications/mark-all-read',
        { method: 'POST' },
        session.workspace.id,
      );
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  const handleNavigateTab = (tab: string, openCreate = false) => {
    setActiveTab(tab as AppTab);
    setAutoOpenCreate(openCreate);
    setMobileNavOpen(false);
  };

  const handleSignOut = async () => {
    await logOut();
    toast.success('Signed out.');
    onNavigatePublic('/');
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#080B12] text-slate-900 dark:text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-5">
        <div className="space-y-6">
          <div className="px-2">
            <button
              type="button"
              onClick={() => onNavigatePublic('/')}
              className="cursor-pointer focus:outline-none"
            >
              <Logo />
            </button>
          </div>

          {session.allWorkspaces.length > 1 ? (
            <div className="px-1">
              <select
                value={session.workspace.id}
                onChange={(e) => onRefreshSession(Number(e.target.value))}
                aria-label="Active workspace"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12] px-3 py-2 text-xs font-medium"
              >
                {session.allWorkspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.plan})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12]">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {session.workspace.name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {session.planConfig.name} Plan · {session.membership.role}
              </div>
            </div>
          )}

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#151D2B] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="px-2 pb-2">
            <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
              {session.profile.fullName || session.profile.email}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
              {session.profile.email}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#151D2B] hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8] hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Context Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC]/90 dark:bg-[#080B12]/90 backdrop-blur-md px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-[#94A3B8] hover:bg-slate-200/60 dark:hover:bg-[#151D2B]"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
              <span>{session.workspace.name}</span>
              <span className="mx-2" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-white">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 relative">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Reminders and notifications"
            >
              <Bell className="h-4 w-4" />
              <span className="font-mono tabular-nums text-xs">{unreadCount}</span>
            </Button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] shadow-2xl p-4 z-50">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Reminders & Notifications
                  </span>
                  <div className="flex items-center gap-2">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] text-[#3B82F6] hover:underline cursor-pointer"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                    No active deadline, follow-up, task, or invoice reminders.
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`py-2.5 flex items-start justify-between gap-2 ${
                          n.isRead ? 'opacity-60' : ''
                        }`}
                      >
                        <div>
                          <div className="text-xs font-medium text-slate-900 dark:text-white">
                            {n.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                            {n.message}
                          </div>
                          {n.dueDate && (
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                              Due {formatDate(n.dueDate)}
                            </div>
                          )}
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className="text-[11px] text-[#3B82F6] hover:underline shrink-0 cursor-pointer"
                          >
                            Done
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="relative z-10 w-64 bg-white dark:bg-[#111827] h-full p-5 flex flex-col justify-between">
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <Logo />
                  <button type="button" onClick={() => setMobileNavOpen(false)}>
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigateTab(item.id)}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                          activeTab === item.id
                            ? 'bg-[#3B82F6] text-white'
                            : 'text-slate-600 dark:text-[#94A3B8]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardModule session={session} onNavigateTab={handleNavigateTab} />
          )}
          {activeTab === 'clients' && (
            <ClientsModule
              session={session}
              autoOpenCreate={autoOpenCreate}
              onConsumeAutoCreate={() => setAutoOpenCreate(false)}
              onUpgradeRequested={() => handleNavigateTab('billing')}
            />
          )}
          {activeTab === 'leads' && (
            <LeadsModule
              session={session}
              autoOpenCreate={autoOpenCreate}
              onConsumeAutoCreate={() => setAutoOpenCreate(false)}
              onUpgradeRequested={() => handleNavigateTab('billing')}
            />
          )}
          {activeTab === 'projects' && (
            <ProjectsModule
              session={session}
              autoOpenCreate={autoOpenCreate}
              onConsumeAutoCreate={() => setAutoOpenCreate(false)}
              onUpgradeRequested={() => handleNavigateTab('billing')}
            />
          )}
          {activeTab === 'invoices' && (
            <InvoicesModule
              session={session}
              autoOpenCreate={autoOpenCreate}
              onConsumeAutoCreate={() => setAutoOpenCreate(false)}
            />
          )}
          {activeTab === 'proposals' && (
            <ProposalsModule
              session={session}
              onUpgradeRequested={() => handleNavigateTab('billing')}
            />
          )}
          {activeTab === 'ai' && (
            <AiAssistantModule
              session={session}
              onUpgradeRequested={() => handleNavigateTab('billing')}
            />
          )}
          {activeTab === 'billing' && (
            <BillingTeamModule
              session={session}
              onRefreshSession={() => onRefreshSession()}
            />
          )}
        </main>
      </div>
    </div>
  );
}
