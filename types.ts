export type PlanId = 'starter' | 'pro' | 'agency';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  targetAudience: string;
  monthlyPriceUsd: number;
  maxClients: number | null;
  maxProjects: number | null;
  maxTeamMembers: number;
  aiMonthlyLimit: number;
  features: {
    crm: boolean;
    basicInvoices: boolean;
    proposalGenerator: boolean;
    advancedAnalytics: boolean;
    aiAssistant: boolean;
    teamPermissions: boolean;
  };
  highlights: string[];
}

export interface Profile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  jobTitle: string;
  avatarUrl: string;
  emailVerified: boolean;
  activeWorkspaceId: number | null;
}

export interface Workspace {
  id: number;
  name: string;
  slug: string;
  ownerId: number;
  companyEmail: string;
  companyPhone: string;
  companyAddress: string;
  currency: string;
}

export interface Subscription {
  id: number;
  workspaceId: number;
  plan: PlanId;
  status: string;
  billingMode: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export interface SessionPayload {
  profile: Profile;
  workspace: Workspace;
  membership: { id: number; role: string; status: string };
  subscription: Subscription;
  planConfig: PlanDefinition;
  allWorkspaces: Array<{ id: number; name: string; slug: string; role: string; plan: string }>;
  aiUsedThisMonth: number;
}

export interface Client {
  id: number;
  workspaceId: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  status: 'active' | 'inactive' | 'prospect';
  projectCount?: number;
  totalProjectValueCents?: number;
  totalInvoicedCents?: number;
  createdAt: string;
}

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'qualified'
  | 'proposal_sent'
  | 'negotiation'
  | 'won'
  | 'lost';

export interface Lead {
  id: number;
  workspaceId: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  status: LeadStatus;
  dealValueCents: number;
  source: string;
  followUpDate: string;
  notes: string;
  convertedClientId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: number;
  projectId: number;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate: string;
}

export interface Project {
  id: number;
  workspaceId: number;
  clientId: number;
  clientName?: string;
  clientCompany?: string;
  name: string;
  description: string;
  status: 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';
  deadline: string;
  budgetCents: number;
  completionPct: number;
  notes: string;
  tasks?: Task[];
  createdAt: string;
}

export interface InvoiceItem {
  id?: number;
  description: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface Payment {
  id: number;
  invoiceId: number;
  amountCents: number;
  paymentDate: string;
  method: string;
  reference: string;
  notes: string;
}

export interface Invoice {
  id: number;
  workspaceId: number;
  clientId: number;
  projectId: number | null;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientAddress: string;
  invoiceNumber: string;
  status: 'draft' | 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'void';
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  taxRateBps: number;
  discountCents: number;
  subtotalCents: number;
  totalCents: number;
  notes: string;
  items: InvoiceItem[];
  payments: Payment[];
  paidCents: number;
  balanceDueCents: number;
}

export interface Proposal {
  id: number;
  workspaceId: number;
  clientId: number | null;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  projectName: string;
  projectDescription: string;
  scopeOfWork: string;
  pricingCents: number;
  timeline: string;
  termsAndConditions: string;
  status: 'draft' | 'sent' | 'accepted' | 'declined';
  updatedAt: string;
}

export interface AppNotification {
  id: number;
  type: 'deadline' | 'follow_up' | 'invoice_due' | 'task_due' | string;
  title: string;
  message: string;
  entityType: string;
  entityId: number | null;
  dueDate: string;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardData {
  metrics: {
    totalClients: number;
    activeLeads: number;
    totalLeads: number;
    wonLeads: number;
    leadConversionRate: number;
    activeProjects: number;
    completedProjects: number;
    outstandingInvoicesCount: number;
    outstandingInvoicesCents: number;
    totalRevenueCents: number;
  };
  revenueChart: Array<{ key: string; label: string; collected: number; invoiced: number }>;
  leadStageSummary: Array<{ stage: string; count: number; valueUsd: number }>;
  projectOverview: Array<{ status: string; count: number }>;
  recentActivities: Array<{
    id: number;
    action: string;
    entityType: string;
    summary: string;
    createdAt: string;
  }>;
  upcomingDeadlines: Array<{
    id: string;
    kind: 'project' | 'invoice' | 'lead';
    title: string;
    subtitle: string;
    date: string;
    status: string;
  }>;
}
