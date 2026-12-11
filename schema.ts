import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Profiles (linked 1:1 to Firebase Auth UID)
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull().default(''),
    jobTitle: text('job_title').notNull().default('Founder'),
    avatarUrl: text('avatar_url').notNull().default(''),
    emailVerified: boolean('email_verified').notNull().default(false),
    activeWorkspaceId: integer('active_workspace_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_uid_idx').on(table.uid)]
);

// 2. Workspaces (multi-tenant isolation boundary)
export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  ownerId: integer('owner_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  companyEmail: text('company_email').notNull().default(''),
  companyPhone: text('company_phone').notNull().default(''),
  companyAddress: text('company_address').notNull().default(''),
  currency: text('currency').notNull().default('USD'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Workspace Members (RBAC & team collaboration)
export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, {
      onDelete: 'cascade',
    }),
    invitedEmail: text('invited_email').notNull().default(''),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'member'
    status: text('status').notNull().default('active'), // 'active' | 'invited'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('wm_workspace_idx').on(table.workspaceId),
    index('wm_profile_idx').on(table.profileId),
  ]
);

// 4. Subscriptions (plan tiers & server-side enforcement)
export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  plan: text('plan').notNull().default('starter'), // 'starter' | 'pro' | 'agency'
  status: text('status').notNull().default('active'), // 'active' | 'trialing' | 'canceled'
  billingMode: text('billing_mode').notNull().default('test_mode'), // 'test_mode' | 'live'
  currentPeriodStart: timestamp('current_period_start').defaultNow().notNull(),
  currentPeriodEnd: timestamp('current_period_end').notNull(),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Clients
export const clients = pgTable(
  'clients',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    company: text('company').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('active'), // 'active' | 'inactive' | 'prospect'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('clients_workspace_idx').on(table.workspaceId)]
);

// 6. Leads (CRM pipeline)
export const leads = pgTable(
  'leads',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    company: text('company').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    status: text('status').notNull().default('new'), // 'new' | 'contacted' | 'qualified' | 'proposal_sent' | 'negotiation' | 'won' | 'lost'
    dealValueCents: integer('deal_value_cents').notNull().default(0),
    source: text('source').notNull().default('Direct'),
    followUpDate: text('follow_up_date').notNull().default(''),
    notes: text('notes').notNull().default(''),
    convertedClientId: integer('converted_client_id').references(() => clients.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('leads_workspace_idx').on(table.workspaceId)]
);

// 7. Projects
export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: integer('client_id')
      .references(() => clients.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('active'), // 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled'
    deadline: text('deadline').notNull().default(''),
    budgetCents: integer('budget_cents').notNull().default(0),
    completionPct: integer('completion_pct').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('projects_workspace_idx').on(table.workspaceId),
    index('projects_client_idx').on(table.clientId),
  ]
);

// 8. Tasks
export const tasks = pgTable(
  'tasks',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    assigneeId: integer('assignee_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('todo'), // 'todo' | 'in_progress' | 'done'
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high'
    dueDate: text('due_date').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('tasks_workspace_idx').on(table.workspaceId),
    index('tasks_project_idx').on(table.projectId),
  ]
);

// 9. Invoices
export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: integer('client_id')
      .references(() => clients.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    invoiceNumber: text('invoice_number').notNull(),
    status: text('status').notNull().default('draft'), // 'draft' | 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'void'
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date').notNull(),
    paymentTerms: text('payment_terms').notNull().default('Net 15'),
    taxRateBps: integer('tax_rate_bps').notNull().default(0), // 1000 = 10%
    discountCents: integer('discount_cents').notNull().default(0),
    subtotalCents: integer('subtotal_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('invoices_workspace_idx').on(table.workspaceId),
    uniqueIndex('invoices_ws_num_idx').on(table.workspaceId, table.invoiceNumber),
  ]
);

// 10. Invoice Items
export const invoiceItems = pgTable(
  'invoice_items',
  {
    id: serial('id').primaryKey(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id, { onDelete: 'cascade' })
      .notNull(),
    description: text('description').notNull(),
    quantity: integer('quantity').notNull().default(1),
    unitPriceCents: integer('unit_price_cents').notNull().default(0),
    lineTotalCents: integer('line_total_cents').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('invoice_items_invoice_idx').on(table.invoiceId)]
);

// 11. Payments (Strict proof of invoice payment)
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id, { onDelete: 'cascade' })
      .notNull(),
    amountCents: integer('amount_cents').notNull(),
    paymentDate: text('payment_date').notNull(),
    method: text('method').notNull().default('bank_transfer'), // 'bank_transfer' | 'card' | 'check' | 'cash' | 'other'
    reference: text('reference').notNull().default(''),
    notes: text('notes').notNull().default(''),
    recordedBy: integer('recorded_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_workspace_idx').on(table.workspaceId),
    index('payments_invoice_idx').on(table.invoiceId),
  ]
);

// 12. Proposals
export const proposals = pgTable(
  'proposals',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: integer('client_id').references(() => clients.id, {
      onDelete: 'set null',
    }),
    clientName: text('client_name').notNull(),
    clientCompany: text('client_company').notNull().default(''),
    clientEmail: text('client_email').notNull().default(''),
    projectName: text('project_name').notNull(),
    projectDescription: text('project_description').notNull().default(''),
    scopeOfWork: text('scope_of_work').notNull().default(''),
    pricingCents: integer('pricing_cents').notNull().default(0),
    timeline: text('timeline').notNull().default(''),
    termsAndConditions: text('terms_and_conditions').notNull().default(''),
    status: text('status').notNull().default('draft'), // 'draft' | 'sent' | 'accepted' | 'declined'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('proposals_workspace_idx').on(table.workspaceId)]
);

// 13. Notifications & Scheduled Reminders
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, {
      onDelete: 'cascade',
    }),
    type: text('type').notNull(), // 'deadline' | 'follow_up' | 'invoice_due' | 'task_due'
    title: text('title').notNull(),
    message: text('message').notNull(),
    entityType: text('entity_type').notNull().default(''),
    entityId: integer('entity_id'),
    dueDate: text('due_date').notNull().default(''),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_workspace_idx').on(table.workspaceId)]
);

// 14. Activity Logs
export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    actorId: integer('actor_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: integer('entity_id'),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('activity_logs_workspace_idx').on(table.workspaceId)]
);

// 15. AI Usage Tracking & Rate Limiting
export const aiUsage = pgTable(
  'ai_usage',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    feature: text('feature').notNull(), // 'email_draft' | 'follow_up' | 'proposal' | 'project_summary' | 'task_list' | 'lead_advice' | 'chat'
    model: text('model').notNull(),
    promptChars: integer('prompt_chars').notNull().default(0),
    outputChars: integer('output_chars').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_usage_workspace_idx').on(table.workspaceId)]
);

// Contact Inquiries (Public Website Contact Form)
export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  company: text('company').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const profilesRelations = relations(profiles, ({ many }) => ({
  memberships: many(workspaceMembers),
  ownedWorkspaces: many(workspaces),
}));

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(profiles, {
    fields: [workspaces.ownerId],
    references: [profiles.id],
  }),
  subscription: one(subscriptions, {
    fields: [workspaces.id],
    references: [subscriptions.workspaceId],
  }),
  members: many(workspaceMembers),
  clients: many(clients),
  leads: many(leads),
  projects: many(projects),
  invoices: many(invoices),
  proposals: many(proposals),
}));

export const clientsRelations = relations(clients, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [clients.workspaceId],
    references: [workspaces.id],
  }),
  projects: many(projects),
  invoices: many(invoices),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [projects.workspaceId],
    references: [workspaces.id],
  }),
  client: one(clients, {
    fields: [projects.clientId],
    references: [clients.id],
  }),
  tasks: many(tasks),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [invoices.workspaceId],
    references: [workspaces.id],
  }),
  client: one(clients, {
    fields: [invoices.clientId],
    references: [clients.id],
  }),
  items: many(invoiceItems),
  payments: many(payments),
}));
