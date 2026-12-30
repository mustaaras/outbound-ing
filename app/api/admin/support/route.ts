import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/auth-helper";
import { getEffectivePlan } from "@/lib/plans";
import { sendSupportReplyUserEmail } from "@/lib/transactional-email";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set(["open", "answered", "closed"]);

function shortTicketId(id: string): string {
  return id.slice(-6).toUpperCase();
}

function serializeAdminTicket(ticket: {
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
}) {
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

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const tickets = await db.supportTicket.findMany({
      orderBy: [{ adminHasUnread: "desc" }, { lastMessageAt: "desc" }],
      take: 100,
      include: {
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
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            senderRole: true,
            senderEmail: true,
            senderName: true,
            body: true,
            createdAt: true,
          },
        },
      },
    });

    const summary = {
      total: tickets.length,
      open: tickets.filter((t) => t.status === "open").length,
      answered: tickets.filter((t) => t.status === "answered").length,
      closed: tickets.filter((t) => t.status === "closed").length,
      unread: tickets.filter((t) => t.adminHasUnread).length,
    };

    return NextResponse.json({
      tickets: tickets.map(serializeAdminTicket),
      summary,
    });
  } catch (err: unknown) {
    console.error("[Admin Support GET]", err);
    return NextResponse.json(
      { error: "Could not load support tickets." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const ticketId =
      typeof payload?.ticketId === "string" ? payload.ticketId.trim() : "";
    const body = typeof payload?.body === "string" ? payload.body.trim() : "";
    const closeAfterReply = Boolean(payload?.closeAfterReply);

    if (!ticketId) {
      return NextResponse.json({ error: "Missing ticketId." }, { status: 400 });
    }
    if (body.length < 1 || body.length > 4000) {
      return NextResponse.json(
        { error: "Reply must be between 1 and 4,000 characters." },
        { status: 400 }
      );
    }

    const existing = await db.supportTicket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        subject: true,
        category: true,
        user: { select: { email: true, name: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    }

    const nextStatus = closeAfterReply ? "closed" : "answered";
    const now = new Date();
    const updated = await db.supportTicket.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        userHasUnread: true,
        adminHasUnread: false,
        lastMessageAt: now,
        messages: {
          create: {
            senderRole: "admin",
            senderEmail: admin.email,
            senderName: "outbound.ing Support",
            body,
          },
        },
      },
      include: {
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
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            senderRole: true,
            senderEmail: true,
            senderName: true,
            body: true,
            createdAt: true,
          },
        },
      },
    });

    let emailSent = false;
    let emailSkippedReason: string | undefined;
    try {
      const emailRes = await sendSupportReplyUserEmail({
        to: existing.user.email,
        userName: existing.user.name,
        ticketId: updated.id,
        shortId: shortTicketId(updated.id),
        subject: updated.subject,
        category: updated.category,
        status: nextStatus,
        replyBody: body,
      });
      emailSent = emailRes.sent;
      emailSkippedReason = emailRes.skippedReason;
    } catch (err: unknown) {
      console.error("[Admin Support] Email notify failed:", err);
      emailSkippedReason =
        err instanceof Error ? err.message : "email_send_failed";
    }

    return NextResponse.json({
      ticket: serializeAdminTicket(updated),
      emailSent,
      emailSkippedReason,
    });
  } catch (err: unknown) {
    console.error("[Admin Support POST]", err);
    return NextResponse.json(
      { error: "Could not send support reply." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const ticketId =
      typeof payload?.ticketId === "string" ? payload.ticketId.trim() : "";
    const action =
      typeof payload?.action === "string" ? payload.action.trim() : "";

    if (!ticketId) {
      return NextResponse.json({ error: "Missing ticketId." }, { status: 400 });
    }

    let data: { adminHasUnread?: boolean; status?: string } | null = null;
    if (action === "mark_read") {
      data = { adminHasUnread: false };
    } else if (action === "set_status") {
      const status =
        typeof payload?.status === "string"
          ? payload.status.trim().toLowerCase()
          : "";
      if (!ALLOWED_STATUSES.has(status)) {
        return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      }
      data = { status, adminHasUnread: false };
    }

    if (!data) {
      return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }

    const updated = await db.supportTicket.update({
      where: { id: ticketId },
      data,
      include: {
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
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            senderRole: true,
            senderEmail: true,
            senderName: true,
            body: true,
            createdAt: true,
          },
        },
      },
    });

    return NextResponse.json({ ticket: serializeAdminTicket(updated) });
  } catch (err: unknown) {
    console.error("[Admin Support PATCH]", err);
    return NextResponse.json(
      { error: "Could not update ticket." },
      { status: 500 }
    );
  }
}
