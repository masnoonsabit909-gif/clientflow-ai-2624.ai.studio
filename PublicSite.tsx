import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { Logo } from './Logo.tsx';
import { Button } from './ui/button.tsx';
import { Input, Label, Textarea } from './ui/input.tsx';

export type PublicPageRoute =
  | '/'
  | '/features'
  | '/pricing'
  | '/about'
  | '/contact'
  | '/privacy'
  | '/terms';

interface PublicSiteProps {
  route: PublicPageRoute;
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigate: (route: string) => void;
  isAuthenticated: boolean;
}

const PRICING_PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For solo freelancers starting out',
    price: '$0',
    cadence: 'Free forever',
    cta: 'Start Free',
    featured: false,
    limits: [
      'Up to 15 clients',
      'Up to 10 projects',
      '7-stage CRM Kanban pipeline',
      'Line-item invoices & PDF export',
      'Payment recording & reminders',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For busy consultants & growing studios',
    price: '$9',
    cadence: 'per month',
    cta: 'Choose Pro',
    featured: true,
    limits: [
      'Up to 200 clients',
      'Unlimited active projects & tasks',
      'Editable Proposal Builder + PDF export',
      'Revenue & conversion analytics',
      'AI Business Assistant (100 runs / mo)',
    ],
  },
  {
    id: 'agency',
    name: 'Agency',
    audience: 'For multi-person service teams',
    price: '$19',
    cadence: 'per month',
    cta: 'Choose Agency',
    featured: false,
    limits: [
      'Unlimited clients & projects',
      'Up to 15 team members',
      'Role-based team permissions (Owner, Admin, Member)',
      'Advanced reporting & team activity feed',
      'AI Business Assistant (500 runs / mo)',
    ],
  },
];

const FAQS = [
  {
    q: 'How is workspace data isolated between different businesses?',
    a: 'Every record—clients, leads, projects, invoices, payments, proposals, and AI logs—is strictly scoped to an authenticated workspace ID verified on the server on every API call.',
  },
  {
    q: 'Can I mark an invoice paid manually without a payment record?',
    a: 'No. ClientFlow AI ties invoice status directly to recorded payment transactions so your total revenue and outstanding balance figures always reflect verified payments.',
  },
  {
    q: 'What happens if I hit the Starter plan client or project limit?',
    a: 'Your existing records remain completely accessible and editable. To add clients beyond 15 or projects beyond 10, you can switch to Pro or Agency inside Workspace Billing.',
  },
  {
    q: 'How does the AI Business Assistant handle my client data?',
    a: 'All AI requests run exclusively on our backend server using your authenticated workspace context. API credentials are never exposed in browser code.',
  },
  {
    q: 'Can I export invoices and proposals as PDFs?',
    a: 'Yes. Every invoice and proposal includes one-click PDF generation formatted with your workspace details, line items, taxes, discounts, and terms.',
  },
];

export function PublicSite({
  route,
  isDark,
  onToggleTheme,
  onNavigate,
  isAuthenticated,
}: PublicSiteProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<'overview' | 'pipeline' | 'invoices'>('overview');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [aboutImgFailed, setAboutImgFailed] = useState(false);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactCompany, setContactCompany] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactStatus, setContactStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactBusy(true);
    setContactStatus(null);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          company: contactCompany,
          subject: contactSubject,
          message: contactMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setContactStatus({ ok: false, msg: data.error || 'Could not submit inquiry.' });
      } else {
        setContactStatus({ ok: true, msg: data.message });
        setContactName('');
        setContactEmail('');
        setContactCompany('');
        setContactSubject('');
        setContactMessage('');
      }
    } catch {
      setContactStatus({ ok: false, msg: 'Network error submitting message.' });
    } finally {
      setContactBusy(false);
    }
  };

  const navClick = (target: string) => {
    setMobileMenuOpen(false);
    onNavigate(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#080B12] dark:text-white flex flex-col">
      {/* 1. Top Navigation Bar (Strict 3-zone Top Bar Contract) */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800/80 bg-[#F8FAFC]/90 dark:bg-[#080B12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navClick('/')}
            className="cursor-pointer focus:outline-none"
          >
            <Logo />
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-[#94A3B8]">
            <button
              type="button"
              onClick={() => navClick('/features')}
              className={`whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer ${
                route === '/features' ? 'text-slate-900 dark:text-white' : ''
              }`}
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => navClick('/pricing')}
              className={`whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer ${
                route === '/pricing' ? 'text-slate-900 dark:text-white' : ''
              }`}
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => navClick('/about')}
              className={`whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer ${
                route === '/about' ? 'text-slate-900 dark:text-white' : ''
              }`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => navClick('/contact')}
              className={`whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer ${
                route === '/contact' ? 'text-slate-900 dark:text-white' : ''
              }`}
            >
              Contact
            </button>
            <button
              type="button"
              onClick={() => navClick(isAuthenticated ? '/app' : '/login')}
              className="whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isAuthenticated ? 'Dashboard' : 'Login'}
            </button>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="hidden md:flex items-center shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={() => navClick(isAuthenticated ? '/app' : '/register')}
            >
              {isAuthenticated ? 'Open Workspace' : 'Start Free'}
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden rounded-lg p-2 text-slate-600 dark:text-[#94A3B8] hover:bg-slate-200/60 dark:hover:bg-[#151D2B]"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-6 py-4 space-y-3">
            {(['/features', '/pricing', '/about', '/contact'] as const).map((path) => (
              <button
                key={path}
                type="button"
                onClick={() => navClick(path)}
                className="block w-full text-left py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                {path.slice(1).charAt(0).toUpperCase() + path.slice(2)}
              </button>
            ))}
            <div className="pt-2 flex items-center gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => navClick(isAuthenticated ? '/app' : '/login')}
              >
                {isAuthenticated ? 'Dashboard' : 'Login'}
              </Button>
              <Button
                className="flex-1"
                onClick={() => navClick(isAuthenticated ? '/app' : '/register')}
              >
                {isAuthenticated ? 'Open App' : 'Start Free'}
              </Button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* ====================================================================
            HOMEPAGE
        ==================================================================== */}
        {route === '/' && (
          <>
            {/* 2. Hero Section */}
            <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <p className="text-sm font-medium text-[#3B82F6] mb-4">
                    Client Operations Platform · Built for Service Businesses
                  </p>
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-white text-balance">
                    Every Client. Every Project. Under Control.
                  </h1>
                  <p className="mt-5 text-base sm:text-lg leading-relaxed text-slate-600 dark:text-[#94A3B8] max-w-xl">
                    Replace scattered spreadsheets, disconnected CRM boards, and manual billing templates. Manage leads, project milestones, proposals, invoices, and AI drafting in one workspace.
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <Button
                      size="lg"
                      onClick={() => navClick(isAuthenticated ? '/app' : '/register')}
                    >
                      {isAuthenticated ? 'Open Workspace' : 'Create Free Workspace'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="lg"
                      onClick={() => navClick('/features')}
                    >
                      Explore Capabilities
                    </Button>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                    <span>Starter plan free forever</span>
                    <span aria-hidden="true">·</span>
                    <span>PostgreSQL workspace isolation</span>
                    <span aria-hidden="true">·</span>
                    <span>PDF invoices & proposals</span>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="h-full min-h-[300px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#151D2B]">
                    {!heroImgFailed ? (
                      <img
                        src="/src/assets/images/hero_agency_workspace_1796908498487.jpg"
                        alt="Consultancy meeting room and client operations studio at dusk"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex flex-col justify-between p-8 bg-gradient-to-br from-[#111827] to-[#080B12] text-white">
                        <div className="text-xs font-mono text-[#94A3B8]">CLIENTFLOW AI</div>
                        <div>
                          <div className="font-display text-2xl font-semibold">
                            Unified Service Operations
                          </div>
                          <p className="mt-2 text-sm text-[#94A3B8]">
                            CRM Pipeline · Project Delivery · Verified Invoicing
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* 3. Interactive Product Dashboard Preview */}
            <section className="border-y border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111827]/60 py-20">
              <div className="mx-auto max-w-6xl px-6">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                      Interactive Workspace Preview
                    </h2>
                    <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-[#94A3B8] max-w-2xl">
                      Inspect how ClientFlow AI organizes active retainers, pipeline stages, and payment-backed invoices inside a single layout.
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#080B12] p-1">
                    {(['overview', 'pipeline', 'invoices'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setPreviewTab(tab)}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          previewTab === tab
                            ? 'bg-white dark:bg-[#151D2B] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab === 'overview' && 'Executive Overview'}
                        {tab === 'pipeline' && 'CRM Kanban'}
                        {tab === 'invoices' && 'Invoicing & PDF'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#080B12] p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-mono text-slate-500 dark:text-[#94A3B8]">
                      Sample Workspace Layout · Northbridge Advisory
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Interactive Preview Mode
                    </div>
                  </div>

                  {previewTab === 'overview' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {[
                        { label: 'Active Clients', value: '24', sub: '3 onboarding this week' },
                        { label: 'Open Pipeline', value: '$48,500', sub: '11 qualified leads' },
                        { label: 'Active Projects', value: '9', sub: '74% avg task completion' },
                        { label: 'Collected Revenue', value: '$112,400', sub: 'Backed by recorded payments' },
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-5"
                        >
                          <div className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                            {kpi.label}
                          </div>
                          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                            {kpi.value}
                          </div>
                          <div className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                            {kpi.sub}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {previewTab === 'pipeline' && (
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      {[
                        { stage: 'Qualified', deal: 'Harbor Logistics Redesign', val: '$14,000' },
                        { stage: 'Proposal Sent', deal: 'Vanguard Annual Retainer', val: '$9,600' },
                        { stage: 'Negotiation', deal: 'Kestrel Analytics Portal', val: '$22,000' },
                        { stage: 'Won', deal: 'Meridian Brand Audit', val: '$7,500' },
                      ].map((card) => (
                        <div
                          key={card.deal}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-4"
                        >
                          <div className="text-xs font-medium text-[#3B82F6]">{card.stage}</div>
                          <div className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                            {card.deal}
                          </div>
                          <div className="mt-3 font-mono text-sm tabular-nums text-slate-600 dark:text-[#94A3B8]">
                            {card.val}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {previewTab === 'invoices' && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-[#94A3B8]">
                            <th className="py-2.5 pr-4 font-medium">Invoice</th>
                            <th className="py-2.5 pr-4 font-medium">Client</th>
                            <th className="py-2.5 pr-4 font-medium">Due Date</th>
                            <th className="py-2.5 pr-4 font-medium">Status</th>
                            <th className="py-2.5 text-right font-medium">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {[
                            { num: 'INV-2026-0041', client: 'Meridian Co.', due: 'Dec 18, 2026', status: 'Paid', total: '$4,800.00' },
                            { num: 'INV-2026-0042', client: 'Harbor Systems', due: 'Dec 24, 2026', status: 'Sent', total: '$7,250.00' },
                            { num: 'INV-2026-0043', client: 'Alder Studio', due: 'Dec 30, 2026', status: 'Draft', total: '$2,100.00' },
                          ].map((row) => (
                            <tr key={row.num}>
                              <td className="py-3 pr-4 font-mono text-xs tabular-nums">{row.num}</td>
                              <td className="py-3 pr-4 font-medium">{row.client}</td>
                              <td className="py-3 pr-4 text-slate-500 dark:text-[#94A3B8] tabular-nums">
                                {row.due}
                              </td>
                              <td className="py-3 pr-4">{row.status}</td>
                              <td className="py-3 text-right font-mono tabular-nums">{row.total}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* 4. Core Features (Asymmetric Bento Grid) */}
            <section className="mx-auto max-w-6xl px-6 py-20">
              <div className="mb-12">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Built for the Complete Client Lifecycle
                </h2>
                <p className="mt-2 text-base text-slate-600 dark:text-[#94A3B8] max-w-2xl">
                  Six integrated modules engineered around how freelancers and agencies actually win, deliver, and bill client work.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7">
                  <div className="text-xs font-mono text-[#3B82F6]">01. CRM & Pipeline</div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                    7-Stage Lead Board with Direct Client Conversion
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8] max-w-xl">
                    Track prospects from New through Contacted, Qualified, Proposal Sent, Negotiation, Won, or Lost. Assign deal values, capture lead sources, schedule follow-up reminders, and convert won deals into active client records with one click.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7">
                  <div className="text-xs font-mono text-[#3B82F6]">02. Client Profiles</div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Centralized Client Ledger
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    Store contacts, company details, notes, status, and live rolled-up project value calculated directly from workspace records.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7">
                  <div className="text-xs font-mono text-[#3B82F6]">03. Delivery</div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Projects, Tasks & Deadlines
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    Organize budgets, deadlines, notes, and task checklists that automatically calculate real completion percentages.
                  </p>
                </div>

                <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7">
                  <div className="text-xs font-mono text-[#3B82F6]">04. Billing & PDF Export</div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Payment-Verified Invoicing & Editable Proposals
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8] max-w-xl">
                    Build multi-line invoices with tax rates, discounts, payment terms, and unique invoice numbers. Record partial or full payments before an invoice is marked paid, and export clean PDFs for both proposals and invoices.
                  </p>
                </div>

                <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7">
                  <div className="text-xs font-mono text-[#3B82F6]">05. AI Business Assistant</div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Workspace-Aware Drafting Powered by Server-Side AI
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8] max-w-xl">
                    Draft client emails, follow-up notes, business proposals, project summaries, task breakdowns, and pipeline recommendations using your workspace context—strictly rate-limited and isolated per customer.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7">
                  <div className="text-xs font-mono text-[#3B82F6]">06. Reminders</div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Automated Deadline Alerts
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    Scheduled database checks surface upcoming project deadlines, lead follow-ups, task due dates, and open invoices.
                  </p>
                </div>
              </div>
            </section>

            {/* 5. How It Works & 6. Benefits */}
            <section className="border-y border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111827]/60 py-20">
              <div className="mx-auto max-w-6xl px-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
                  <div className="lg:col-span-5">
                    <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                      How It Works
                    </h2>
                    <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-[#94A3B8]">
                      Go from first prospect touchpoint to collected revenue in three structured stages.
                    </p>
                  </div>
                  <div className="lg:col-span-7 space-y-8">
                    {[
                      {
                        step: '01. Capture & Qualify Leads',
                        desc: 'Log inbound opportunities with deal values, sources, and follow-up dates. Move deals across Kanban stages and generate tailored proposals when ready.',
                      },
                      {
                        step: '02. Deliver Projects & Milestones',
                        desc: 'Convert won leads into clients in one click, spin up scoped projects with budgets and deadlines, and track task completion in real time.',
                      },
                      {
                        step: '03. Invoice, Collect & Monitor Revenue',
                        desc: 'Issue unique numbered invoices, download client-ready PDFs, record verified payments, and watch live revenue analytics update automatically.',
                      },
                    ].map((item) => (
                      <div
                        key={item.step}
                        className="pb-6 border-b border-slate-200 dark:border-slate-800 last:border-b-0 last:pb-0"
                      >
                        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                          {item.step}
                        </h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                          {item.desc}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 7. Pricing */}
            <section className="mx-auto max-w-6xl px-6 py-20">
              <div className="text-center max-w-2xl mx-auto mb-12">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Transparent Subscription Tiers
                </h2>
                <p className="mt-2 text-base text-slate-600 dark:text-[#94A3B8]">
                  Start free on Starter. Upgrade to Pro or Agency as your client roster and team expand.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {PRICING_PLANS.map((plan) => (
                  <div
                    key={plan.id}
                    className={`rounded-xl border p-7 flex flex-col justify-between bg-white dark:bg-[#151D2B] ${
                      plan.featured
                        ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                          {plan.name}
                        </h3>
                        {plan.featured && (
                          <span className="text-xs font-medium text-[#3B82F6]">Most Popular</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                        {plan.audience}
                      </p>

                      <div className="mt-6 flex items-baseline gap-1.5">
                        <span className="font-display text-4xl font-bold tabular-nums text-slate-900 dark:text-white">
                          {plan.price}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                          / {plan.cadence}
                        </span>
                      </div>

                      <ul className="mt-6 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-6">
                        {plan.limits.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                            <Check className="h-4 w-4 text-[#3B82F6] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Button
                      variant={plan.featured ? 'default' : 'secondary'}
                      className="mt-8 w-full"
                      onClick={() => navClick(isAuthenticated ? '/app' : '/register')}
                    >
                      {plan.cta}
                    </Button>
                  </div>
                ))}
              </div>
            </section>

            {/* 8. FAQ */}
            <section className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111827]/60 py-20">
              <div className="mx-auto max-w-3xl px-6">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-center mb-10">
                  Frequently Asked Questions
                </h2>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
                  {FAQS.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={item.q} className="py-4">
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          className="flex w-full items-center justify-between gap-4 text-left font-medium text-slate-900 dark:text-white cursor-pointer"
                        >
                          <span>{item.q}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                            {item.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 9. Final CTA */}
            <section className="mx-auto max-w-6xl px-6 py-20">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] px-8 py-12 text-center">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                  Bring Order to Every Client Engagement
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-[#94A3B8] max-w-xl mx-auto">
                  Launch your workspace in seconds on the free Starter plan and manage your full client pipeline from one source of truth.
                </p>
                <div className="mt-7 flex justify-center">
                  <Button
                    size="lg"
                    onClick={() => navClick(isAuthenticated ? '/app' : '/register')}
                  >
                    {isAuthenticated ? 'Go to Dashboard' : 'Start Free Workspace'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ====================================================================
            FEATURES PAGE
        ==================================================================== */}
        {route === '/features' && (
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="max-w-2xl mb-14">
              <p className="text-sm font-medium text-[#3B82F6] mb-2">Platform Capabilities</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Every Workflow Connected in PostgreSQL
              </h1>
              <p className="mt-3 text-base text-slate-600 dark:text-[#94A3B8]">
                Every module reads and writes live workspace records so pipeline changes, task progress, and recorded invoice payments always stay synchronized.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[
                {
                  num: '01. Client Directory & Profiles',
                  text: 'Searchable, filterable client roster with contact records, billing addresses, notes, status tracking, and automatic project value rollups.',
                },
                {
                  num: '02. 7-Stage CRM Kanban',
                  text: 'Track leads across New, Contacted, Qualified, Proposal Sent, Negotiation, Won, and Lost. Filter by source, monitor conversion rates, and convert won deals to clients.',
                },
                {
                  num: '03. Project & Task Execution',
                  text: 'Manage budgets, deadlines, and notes alongside granular task checklists that automatically compute completion percentages.',
                },
                {
                  num: '04. Payment-Backed Invoicing',
                  text: 'Create unique numbered invoices with multiple line items, taxes, discounts, and due dates. Status updates to Paid only when payments are recorded, with instant PDF export.',
                },
                {
                  num: '05. Editable Proposal Builder',
                  text: 'Draft client-ready proposals with scope of work, timeline, pricing, and terms, edit freely, and download formatted PDFs.',
                },
                {
                  num: '06. Server-Side AI Assistant',
                  text: 'Generate client emails, follow-up messages, proposals, project summaries, task lists, and CRM advice with strict per-workspace authorization and usage quotas.',
                },
              ].map((feat) => (
                <div
                  key={feat.num}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7"
                >
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {feat.num}
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {feat.text}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ====================================================================
            PRICING PAGE
        ==================================================================== */}
        {route === '/pricing' && (
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="max-w-2xl mb-12">
              <p className="text-sm font-medium text-[#3B82F6] mb-2">Subscription Plans</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Simple Monthly Pricing Built for Margin
              </h1>
              <p className="mt-3 text-base text-slate-600 dark:text-[#94A3B8]">
                Plan limits are enforced server-side. Upgrade or switch plans inside Workspace Billing at any time.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
              {PRICING_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`rounded-xl border p-7 flex flex-col justify-between bg-white dark:bg-[#151D2B] ${
                    plan.featured
                      ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/30'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <h2 className="font-display text-lg font-semibold">{plan.name}</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                      {plan.audience}
                    </p>
                    <div className="mt-5 flex items-baseline gap-1.5">
                      <span className="font-display text-4xl font-bold tabular-nums">
                        {plan.price}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        / {plan.cadence}
                      </span>
                    </div>
                    <ul className="mt-6 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-6">
                      {plan.limits.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5 text-sm">
                          <Check className="h-4 w-4 text-[#3B82F6] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant={plan.featured ? 'default' : 'secondary'}
                    className="mt-8 w-full"
                    onClick={() => navClick(isAuthenticated ? '/app' : '/register')}
                  >
                    {plan.cta}
                  </Button>
                </div>
              ))}
            </div>

            {/* Comparison Matrix */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-[#94A3B8]">
                    <th className="p-4 font-medium">Capability</th>
                    <th className="p-4 font-medium">Starter ($0)</th>
                    <th className="p-4 font-medium">Pro ($9/mo)</th>
                    <th className="p-4 font-medium">Agency ($19/mo)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {[
                    ['Client Capacity', 'Up to 15', 'Up to 200', 'Unlimited'],
                    ['Active Projects', 'Up to 10', 'Unlimited', 'Unlimited'],
                    ['CRM Pipeline & Invoices', 'Included', 'Included', 'Included'],
                    ['Proposal Generator + PDF', '—', 'Included', 'Included'],
                    ['AI Business Assistant', '—', '100 runs / mo', '500 runs / mo'],
                    ['Team Members & Permissions', '1 owner', '1 owner', 'Up to 15 seats'],
                  ].map((row) => (
                    <tr key={row[0]}>
                      <td className="p-4 font-medium">{row[0]}</td>
                      <td className="p-4 text-slate-600 dark:text-[#94A3B8]">{row[1]}</td>
                      <td className="p-4 text-slate-600 dark:text-[#94A3B8]">{row[2]}</td>
                      <td className="p-4 text-slate-600 dark:text-[#94A3B8]">{row[3]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ====================================================================
            ABOUT PAGE
        ==================================================================== */}
        {route === '/about' && (
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-sm font-medium text-[#3B82F6] mb-2">About CLIENTFLOW AI</p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Software Designed for Independent Service Operators
                </h1>
                <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  Freelancers, consultancies, and digital agencies spend too many billable hours stitching together CRM spreadsheets, document editors, task trackers, and invoice templates.
                </p>
                <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  CLIENTFLOW AI unifies the entire operational workflow—from initial lead qualification and proposal drafting to milestone delivery and verified payment tracking—inside a clean, fast workspace.
                </p>
                <div className="mt-8">
                  <Button onClick={() => navClick('/register')}>Create Free Workspace</Button>
                </div>
              </div>
              <div className="lg:col-span-6">
                <div className="h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#151D2B]">
                  {!aboutImgFailed ? (
                    <img
                      src="/src/assets/images/about_studio_team_1796908498631.jpg"
                      alt="Agency strategists reviewing client project timelines"
                      referrerPolicy="no-referrer"
                      onError={() => setAboutImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full p-8 flex items-end bg-gradient-to-br from-[#151D2B] to-[#080B12] text-white">
                      <div>
                        <div className="font-display text-xl font-semibold">CLIENTFLOW AI</div>
                        <p className="text-sm text-[#94A3B8] mt-1">
                          Built for operational clarity.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ====================================================================
            CONTACT PAGE
        ==================================================================== */}
        {route === '/contact' && (
          <section className="mx-auto max-w-3xl px-6 py-16">
            <div className="mb-10">
              <p className="text-sm font-medium text-[#3B82F6] mb-2">Contact Us</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Questions About Agency Plans or Onboarding?
              </h1>
              <p className="mt-2 text-base text-slate-600 dark:text-[#94A3B8]">
                Send a note directly through the form below and our team will follow up via email.
              </p>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7 space-y-5"
            >
              {contactStatus && (
                <div
                  className={`rounded-lg border px-4 py-3 text-sm ${
                    contactStatus.ok
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                  }`}
                >
                  {contactStatus.msg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="c-name">Your Name</Label>
                  <Input
                    id="c-name"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Jordan Lee"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="c-email">Email Address</Label>
                  <Input
                    id="c-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="jordan@agency.com"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="c-company">Company (Optional)</Label>
                  <Input
                    id="c-company"
                    value={contactCompany}
                    onChange={(e) => setContactCompany(e.target.value)}
                    placeholder="Northbridge Studio"
                  />
                </div>
                <div>
                  <Label htmlFor="c-subject">Subject</Label>
                  <Input
                    id="c-subject"
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="Agency plan question"
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="c-msg">Message</Label>
                <Textarea
                  id="c-msg"
                  rows={5}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your team size or workflow requirements..."
                  required
                />
              </div>

              <Button type="submit" disabled={contactBusy}>
                {contactBusy ? 'Sending...' : 'Send Inquiry'}
              </Button>
            </form>
          </section>
        )}

        {/* ====================================================================
            PRIVACY POLICY & TERMS OF SERVICE
        ==================================================================== */}
        {route === '/privacy' && (
          <section className="mx-auto max-w-3xl px-6 py-16 space-y-6">
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              Privacy Policy
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Last updated: December 2026
            </p>
            <div className="space-y-4 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              <p>
                CLIENTFLOW AI collects only the account and workspace data necessary to operate your CRM, project management, invoicing, proposal, and AI assistant workflows.
              </p>
              <p>
                Authentication is handled securely through Firebase Authentication. All client, lead, project, invoice, and payment data you store is isolated to your authorized workspace inside PostgreSQL and is never shared across customer accounts.
              </p>
              <p>
                When you invoke the AI Business Assistant, only the context you select for that request is transmitted server-side to generate your response. API keys remain strictly on the server.
              </p>
            </div>
          </section>
        )}

        {route === '/terms' && (
          <section className="mx-auto max-w-3xl px-6 py-16 space-y-6">
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              Terms of Service
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Last updated: December 2026
            </p>
            <div className="space-y-4 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              <p>
                By creating a CLIENTFLOW AI workspace, you agree to maintain accurate account credentials and use the platform solely for lawful business operations.
              </p>
              <p>
                Subscription plans (Starter, Pro, Agency) govern client, project, team seat, and monthly AI usage limits. Test subscription states are provided for workspace evaluation until a live payment processor is configured.
              </p>
              <p>
                You retain full ownership of all client records, proposals, invoices, and project files created within your workspace.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* 10. Professional Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080B12] py-12">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 pb-10 border-b border-slate-200 dark:border-slate-800">
            <div className="col-span-2 md:col-span-1">
              <Logo />
              <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                Every Client. Every Project. Under Control.
              </p>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
                Product
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                <li>
                  <button type="button" onClick={() => navClick('/features')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Features
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('/pricing')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Pricing
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('/about')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    About
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('/contact')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Contact
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
                Account
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                <li>
                  <button type="button" onClick={() => navClick('/login')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Sign In
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('/register')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Create Account
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
                Legal & Appearance
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                <li>
                  <button type="button" onClick={() => navClick('/privacy')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('/terms')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Terms of Service
                  </button>
                </li>
                <li className="pt-1">
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                    {isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-[#94A3B8]">
            <span>© {new Date().getFullYear()} CLIENTFLOW AI. All rights reserved.</span>
            <span>Client Operations Software</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
