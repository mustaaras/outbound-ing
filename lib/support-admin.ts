import { db } from "@/lib/db";
import { getEffectivePlan } from "@/lib/plans";

export interface AdminSupportMessage {
  id: string;
  senderRole: "user" | "admin" | string;
  senderEmail: string;
  senderName: string | null;
  body: string;
  createdAt: string;
}

export interface AdminSupportTicket {
  id: string;
  shortId: string;
  subject: string;
  category: string;
  status: "open" | "answered" | "closed" | string;
  userHasUnread: boolean;
  adminHasUnread: boolean;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    name: string | null;
    effectivePlan: string;
    effectivePlanName: string;
  };
  messages: AdminSupportMessage[];
}

export interface AdminSupportSummary {
  total: number;
  open: number;
  answered: number;
  closed: number;
  unread: number;
}

export const ADMIN_TICKET_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      name: true,
      planTier: true,
      subscriptionStatus: true,
    },
  },
  messages: {
    orderBy: { createdAt: "asc" as const },
    select: {
      id: true,
      senderRole: true,
      senderEmail: true,
      senderName: true,
      body: true,
      createdAt: true,
    },
  },
};

export function shortTicketId(id: string): string {
  return id.slice(-6).toUpperCase();
}

export function serializeAdminTicket(ticket: {
  id: string;
  subject: string;
  category: string;
  status: string;
  userHasUnread: boolean;
  adminHasUnread: boolean;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
  user: {
    id: string;
    email: string;
    name: string | null;
    planTier: string;
    subscriptionStatus: string | null;
  };
  messages: Array<{
    id: string;
    senderRole: string;
    senderEmail: string;
    senderName: string | null;
    body: string;
    createdAt: Date;
  }>;
}): AdminSupportTicket {
  const effectivePlan = getEffectivePlan(ticket.user);
  return {
    id: ticket.id,
    shortId: shortTicketId(ticket.id),
    subject: ticket.subject,
    category: ticket.category,
    status: ticket.status,
    userHasUnread: ticket.userHasUnread,
    adminHasUnread: ticket.adminHasUnread,
    lastMessageAt: ticket.lastMessageAt.toISOString(),
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    user: {
      id: ticket.user.id,
      email: ticket.user.email,
      name: ticket.user.name,
      effectivePlan: effectivePlan.id,
      effectivePlanName: effectivePlan.name,
    },
    messages: ticket.messages.map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      senderEmail: m.senderEmail,
      senderName: m.senderName,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function fetchAdminSupportTickets(): Promise<{
  tickets: AdminSupportTicket[];
  summary: AdminSupportSummary;
}> {
  const tickets = await db.supportTicket.findMany({
    orderBy: [{ adminHasUnread: "desc" }, { lastMessageAt: "desc" }],
    take: 100,
    include: ADMIN_TICKET_INCLUDE,
  });

  const summary: AdminSupportSummary = {
    total: tickets.length,
    open: tickets.filter((t) => t.status === "open").length,
    answered: tickets.filter((t) => t.status === "answered").length,
    closed: tickets.filter((t) => t.status === "closed").length,
    unread: tickets.filter((t) => t.adminHasUnread).length,
  };

  return {
    tickets: tickets.map(serializeAdminTicket),
    summary,
  };
}
