export type PlanId = 'starter' | 'pro' | 'agency';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  targetAudience: string;
  monthlyPriceUsd: number;
  maxClients: number | null; // null = unlimited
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

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    targetAudience: 'For solo freelancers starting out',
    monthlyPriceUsd: 0,
    maxClients: 15,
    maxProjects: 10,
    maxTeamMembers: 1,
    aiMonthlyLimit: 0,
    features: {
      crm: true,
      basicInvoices: true,
      proposalGenerator: false,
      advancedAnalytics: false,
      aiAssistant: false,
      teamPermissions: false,
    },
    highlights: [
      'Up to 15 active clients',
      'Up to 10 projects & task lists',
      '7-stage CRM lead pipeline',
      'Line-item invoices & PDF export',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    targetAudience: 'For busy consultants & growing studios',
    monthlyPriceUsd: 9,
    maxClients: 200,
    maxProjects: null,
    maxTeamMembers: 1,
    aiMonthlyLimit: 100,
    features: {
      crm: true,
      basicInvoices: true,
      proposalGenerator: true,
      advancedAnalytics: true,
      aiAssistant: true,
      teamPermissions: false,
    },
    highlights: [
      'Up to 200 clients & unlimited projects',
      'Editable proposal builder with PDF export',
      'Revenue & pipeline analytics',
      'AI Business Assistant (100 runs / month)',
    ],
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    targetAudience: 'For multi-person service teams',
    monthlyPriceUsd: 19,
    maxClients: null,
    maxProjects: null,
    maxTeamMembers: 15,
    aiMonthlyLimit: 500,
    features: {
      crm: true,
      basicInvoices: true,
      proposalGenerator: true,
      advancedAnalytics: true,
      aiAssistant: true,
      teamPermissions: true,
    },
    highlights: [
      'Unlimited clients & unlimited projects',
      'Up to 15 team members with role permissions',
      'Advanced reporting & team activity feed',
      'AI Business Assistant (500 runs / month)',
    ],
  },
};

export function getPlanConfig(plan: string | undefined | null): PlanDefinition {
  if (plan === 'pro' || plan === 'agency' || plan === 'starter') {
    return PLAN_CATALOG[plan];
  }
  return PLAN_CATALOG.starter;
}
