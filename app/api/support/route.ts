import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { getAdminEmails } from "@/lib/plans";
import { sendSupportTicketAdminEmail } from "@/lib/transactional-email";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set([
  "general",
  "billing",
  "deliverability",
  "bug",
  "feature",
]);

function shortTicketId(id: string): string {
  return id.slice(-6).toUpperCase();
}

function serializeTicket<
  T extends {
    id: string;
    subject: string;
    category: string;
    status: string;
    userHasUnread: boolean;
    adminHasUnread: boolean;
    lastMessageAt: Date;
    createdAt: Date;
    updatedAt: Date;
    messages: Array<{
      id: string;
      senderRole: string;
      senderEmail: string;
      senderName: string | null;
      body: string;
      createdAt: Date;
    }>;
  },
>(ticket: T) {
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
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tickets = await db.supportTicket.findMany({
      where: { userId: user.id },
      orderBy: [{ lastMessageAt: "desc" }],
      take: 50,
      include: {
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

    const unreadCount = tickets.filter((t) => t.userHasUnread).length;

    return NextResponse.json({
      tickets: tickets.map(serializeTicket),
      unreadCount,
    });
  } catch (err: unknown) {
    console.error("[Support GET]", err);
    return NextResponse.json(
      { error: "Could not load support tickets." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const ticketId =
      typeof payload?.ticketId === "string" ? payload.ticketId.trim() : "";
    const messageBody =
      typeof payload?.body === "string" ? payload.body.trim() : "";

    // Reply to existing ticket
    if (ticketId) {
      if (messageBody.length < 2 || messageBody.length > 4000) {
        return NextResponse.json(
          { error: "Reply must be between 2 and 4,000 characters." },
          { status: 400 }
        );
      }

      const existing = await db.supportTicket.findFirst({
        where: { id: ticketId, userId: user.id },
        select: { id: true, subject: true, category: true },
      });
      if (!existing) {
        return NextResponse.json(
          { error: "Support ticket not found." },
          { status: 404 }
        );
      }

      const now = new Date();
      const updated = await db.supportTicket.update({
        where: { id: existing.id },
        data: {
          status: "open",
          adminHasUnread: true,
          userHasUnread: false,
          lastMessageAt: now,
          messages: {
            create: {
              senderRole: "user",
              senderEmail: user.email,
              senderName: user.name || user.senderName || null,
              body: messageBody,
            },
          },
        },
        include: {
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

      const adminEmails = getAdminEmails();
      let emailNotified = false;
      const results = await Promise.allSettled(
        adminEmails.map((to) =>
          sendSupportTicketAdminEmail({
            to,
            ticketId: updated.id,
            shortId: shortTicketId(updated.id),
            subject: updated.subject,
            category: updated.category,
            messageBody,
            userEmail: user.email,
            userName: user.name || user.senderName || null,
            planName: user.plan.name,
            isNewTicket: false,
          })
        )
      );
      emailNotified = results.some(
        (r) => r.status === "fulfilled" && r.value.sent
      );

      return NextResponse.json({
        ticket: serializeTicket(updated),
        emailNotified,
      });
    }

    // Create new ticket
    const subject =
      typeof payload?.subject === "string" ? payload.subject.trim() : "";
    const rawCategory =
      typeof payload?.category === "string"
        ? payload.category.trim().toLowerCase()
        : "general";
    const category = ALLOWED_CATEGORIES.has(rawCategory)
      ? rawCategory
      : "general";

    if (subject.length < 3 || subject.length > 140) {
      return NextResponse.json(
        { error: "Subject must be between 3 and 140 characters." },
        { status: 400 }
      );
    }
    if (messageBody.length < 5 || messageBody.length > 4000) {
      return NextResponse.json(
        { error: "Message must be between 5 and 4,000 characters." },
        { status: 400 }
      );
    }

    const now = new Date();
    const created = await db.supportTicket.create({
      data: {
        userId: user.id,
        subject,
        category,
        status: "open",
        userHasUnread: false,
        adminHasUnread: true,
        lastMessageAt: now,
        messages: {
          create: {
            senderRole: "user",
            senderEmail: user.email,
            senderName: user.name || user.senderName || null,
            body: messageBody,
          },
        },
      },
      include: {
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

    const adminEmails = getAdminEmails();
    const results = await Promise.allSettled(
      adminEmails.map((to) =>
        sendSupportTicketAdminEmail({
          to,
          ticketId: created.id,
          shortId: shortTicketId(created.id),
          subject: created.subject,
          category: created.category,
          messageBody,
          userEmail: user.email,
          userName: user.name || user.senderName || null,
          planName: user.plan.name,
          isNewTicket: true,
        })
      )
    );
    const emailNotified = results.some(
      (r) => r.status === "fulfilled" && r.value.sent
    );

    return NextResponse.json(
      {
        ticket: serializeTicket(created),
        emailNotified,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[Support POST]", err);
    return NextResponse.json(
      { error: "Could not submit support request." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

    const existing = await db.supportTicket.findFirst({
      where: { id: ticketId, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Support ticket not found." },
        { status: 404 }
      );
    }

    const data =
      action === "mark_read"
        ? { userHasUnread: false }
        : action === "close"
          ? { status: "closed", userHasUnread: false }
          : action === "reopen"
            ? { status: "open", adminHasUnread: true }
            : null;

    if (!data) {
      return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }

    const updated = await db.supportTicket.update({
      where: { id: existing.id },
      data,
      include: {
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

    return NextResponse.json({ ticket: serializeTicket(updated) });
  } catch (err: unknown) {
    console.error("[Support PATCH]", err);
    return NextResponse.json(
      { error: "Could not update ticket." },
      { status: 500 }
    );
  }
}
