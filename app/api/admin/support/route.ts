import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/auth-helper";
import {
  ADMIN_TICKET_INCLUDE,
  fetchAdminSupportTickets,
  serializeAdminTicket,
  shortTicketId,
} from "@/lib/support-admin";
import { sendSupportReplyUserEmail } from "@/lib/transactional-email";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set(["open", "answered", "closed"]);

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { tickets, summary } = await fetchAdminSupportTickets();

    return NextResponse.json({
      tickets,
      summary,
    });
  } catch (err: unknown) {
    console.error("[Admin Support GET]", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not load support tickets.",
      },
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
      include: ADMIN_TICKET_INCLUDE,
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
      include: ADMIN_TICKET_INCLUDE,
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
