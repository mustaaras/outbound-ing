import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { safeDecrypt } from "@/lib/crypto";
import {
  MAILBOX_PRESETS,
  normalizeSmtpPassword,
  testSmtpConnection,
  type MailboxProvider,
} from "@/lib/outbound/mailer";
import { testImapConnection } from "@/lib/outbound/imap-sync";

export async function POST(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    let smtpHost = "";
    let smtpPort = 587;
    let smtpSecure = false;
    let smtpUser = "";
    let smtpPass = "";
    let imapHost = "";
    let imapPort = 993;
    let imapEnabled = true;
    let mailboxId: string | null = null;

    if (body?.id) {
      const existing = await db.outboundMailbox.findFirst({
        where: { id: String(body.id), userId: user.id },
      });
      if (!existing) {
        return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
      }
      mailboxId = existing.id;
      smtpHost = existing.smtpHost;
      smtpPort = existing.smtpPort;
      smtpSecure = existing.smtpSecure;
      smtpUser = existing.smtpUser;
      smtpPass = normalizeSmtpPassword(
        safeDecrypt(existing.smtpPass) || "",
        existing.provider,
        smtpHost
      );
      imapHost = existing.imapHost || "";
      imapPort = existing.imapPort;
      imapEnabled = existing.imapEnabled;
    } else {
      const provider = (
        typeof body?.provider === "string" &&
        Object.prototype.hasOwnProperty.call(MAILBOX_PRESETS, body.provider)
          ? body.provider
          : "gmail"
      ) as MailboxProvider;
      const preset = MAILBOX_PRESETS[provider];
      smtpHost = String(body?.smtpHost || preset.smtpHost).trim();
      smtpPort = Number(body?.smtpPort) || preset.smtpPort;
      smtpSecure =
        typeof body?.smtpSecure === "boolean"
          ? body.smtpSecure
          : smtpPort === 465;
      smtpUser = String(body?.smtpUser || body?.fromAddress || "").trim();
      smtpPass = normalizeSmtpPassword(
        String(body?.smtpPass || ""),
        provider,
        smtpHost
      );
      imapHost = String(body?.imapHost || preset.imapHost || "").trim();
      imapPort = Number(body?.imapPort) || preset.imapPort || 993;
      imapEnabled =
        typeof body?.imapEnabled === "boolean" ? body.imapEnabled : Boolean(imapHost);
    }

    if (!smtpHost || !smtpUser || !smtpPass) {
      return NextResponse.json(
        { error: "SMTP host, username, and password are required." },
        { status: 400 }
      );
    }

    const smtp = await testSmtpConnection({
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
    });

    const imap =
      imapEnabled && imapHost
        ? await testImapConnection({ imapHost, imapPort, smtpUser, smtpPass })
        : null;

    if (mailboxId) {
      const errMsg = !smtp.ok
        ? `SMTP: ${smtp.error}`
        : imap && !imap.ok
          ? `IMAP: ${imap.error}`
          : null;
      await db.outboundMailbox.update({
        where: { id: mailboxId },
        data: {
          lastVerifiedAt: smtp.ok ? new Date() : undefined,
          lastError: errMsg,
        },
      });
    }

    return NextResponse.json({
      ok: smtp.ok && (!imap || imap.ok),
      smtp,
      imap,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test failed" },
      { status: 500 }
    );
  }
}
