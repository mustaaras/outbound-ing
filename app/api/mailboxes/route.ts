import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { encryptSecret, safeDecrypt } from "@/lib/crypto";
import { HIGH_VOLUME_DAILY_CAP_THRESHOLD } from "@/lib/plans";
import { syncUserCapsForPlan } from "@/lib/outbound/processor";
import {
  formatSmtpAuthHint,
  getUserMailboxes,
  invalidateMailboxTransporter,
  isPermanentSmtpAuthError,
  MAILBOX_PRESETS,
  normalizeSmtpPassword,
  testSmtpConnection,
  type MailboxProvider,
} from "@/lib/outbound/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.plan.id !== "free") {
    await syncUserCapsForPlan(user.id, user.plan.id, {
      onlyIfOlderThan: user.updatedAt,
    });
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [mailboxes, sentCounts] = await Promise.all([
    getUserMailboxes(user.id),
    db.outboundJob.groupBy({
      by: ["senderMailboxId"],
      where: {
        sentAt: { gte: startOfDay },
        campaign: { userId: user.id },
        senderMailboxId: { not: null },
      },
      _count: { id: true },
    }),
  ]);

  const countMap = new Map(
    sentCounts.map((r) => [r.senderMailboxId || "", r._count.id])
  );

  return NextResponse.json({
    mailboxes: mailboxes.map((m) => ({
      ...m,
      sentToday: countMap.get(m.id) || 0,
    })),
    presets: MAILBOX_PRESETS,
    plan: user.plan,
  });
}

export async function POST(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const count = await db.outboundMailbox.count({ where: { userId: user.id } });
    if (count >= user.plan.maxMailboxes) {
      return NextResponse.json(
        {
          error: `Your ${user.plan.name} plan allows up to ${user.plan.maxMailboxes} mailbox(es). Upgrade to connect more.`,
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const provider = (
      typeof body?.provider === "string" &&
      Object.prototype.hasOwnProperty.call(MAILBOX_PRESETS, body.provider)
        ? body.provider
        : "gmail"
    ) as MailboxProvider;
    const preset = MAILBOX_PRESETS[provider];

    const fromAddress = String(body?.fromAddress || "").trim().toLowerCase();
    const fromName = String(
      body?.fromName || user.senderName || user.name || ""
    ).trim();
    const smtpUser = String(body?.smtpUser || fromAddress).trim();
    const smtpHost = String(body?.smtpHost || preset.smtpHost).trim();
    const smtpPass = normalizeSmtpPassword(
      String(body?.smtpPass || ""),
      provider,
      smtpHost
    );
    const smtpPort = Number(body?.smtpPort) || preset.smtpPort;
    const smtpSecure =
      typeof body?.smtpSecure === "boolean"
        ? body.smtpSecure
        : smtpPort === 465;
    const imapHost = String(body?.imapHost || preset.imapHost || "").trim() || null;
    const imapPort = Number(body?.imapPort) || preset.imapPort || 993;
    const imapEnabled =
      typeof body?.imapEnabled === "boolean" ? body.imapEnabled : Boolean(imapHost);
    const replyTo = String(body?.replyTo || "").trim().toLowerCase() || null;
    const label = String(body?.label || fromAddress).trim();
    const defaultMailboxCap = Math.min(
      HIGH_VOLUME_DAILY_CAP_THRESHOLD,
      user.plan.maxPerMailboxDailyCap
    );
    const dailyCap = Math.max(
      1,
      Math.min(
        user.plan.maxPerMailboxDailyCap,
        Number(body?.dailyCap) || defaultMailboxCap
      )
    );

    if (
      dailyCap > HIGH_VOLUME_DAILY_CAP_THRESHOLD &&
      body?.acceptHighVolumeRisk !== true
    ) {
      return NextResponse.json(
        {
          error:
            "You must accept the high-volume sending risk terms before setting a daily cap above 80 emails/day.",
        },
        { status: 400 }
      );
    }

    if (!fromAddress || !fromAddress.includes("@")) {
      return NextResponse.json(
        { error: "Valid sender email address is required." },
        { status: 400 }
      );
    }
    if (!fromName) {
      return NextResponse.json(
        { error: "Sender display name is required." },
        { status: 400 }
      );
    }
    if (!smtpHost) {
      return NextResponse.json(
        { error: "SMTP host is required." },
        { status: 400 }
      );
    }
    if (!smtpPass) {
      return NextResponse.json(
        { error: "SMTP password / App Password is required." },
        { status: 400 }
      );
    }

    const smtpCheck = await testSmtpConnection({
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
    });
    if (!smtpCheck.ok) {
      const error = isPermanentSmtpAuthError(smtpCheck.error)
        ? formatSmtpAuthHint(provider, smtpCheck.error || "")
        : `SMTP connection failed: ${smtpCheck.error || "unable to connect"}`;
      return NextResponse.json({ error }, { status: 400 });
    }

    const encryptedPass = encryptSecret(smtpPass);

    const created = await db.outboundMailbox.create({
      data: {
        userId: user.id,
        label,
        fromName,
        fromAddress,
        replyTo,
        provider,
        smtpHost,
        smtpPort,
        smtpSecure,
        smtpUser,
        smtpPass: encryptedPass,
        imapHost,
        imapPort,
        imapEnabled,
        dailyCap,
        isActive: true,
        lastVerifiedAt: new Date(),
        lastError: null,
      },
      select: {
        id: true,
        label: true,
        fromName: true,
        fromAddress: true,
        provider: true,
        dailyCap: true,
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, mailbox: created }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save mailbox";
    if (msg.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "This email address is already connected." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const id = String(body?.id || "");
    if (!id) {
      return NextResponse.json({ error: "Missing mailbox id" }, { status: 400 });
    }

    const existing = await db.outboundMailbox.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};
    if (typeof body.label === "string" && body.label.trim())
      data.label = body.label.trim();
    if (typeof body.fromName === "string" && body.fromName.trim())
      data.fromName = body.fromName.trim();
    if (body.replyTo !== undefined)
      data.replyTo = String(body.replyTo || "").trim().toLowerCase() || null;
    if (typeof body.smtpHost === "string" && body.smtpHost.trim())
      data.smtpHost = body.smtpHost.trim();
    if (body.smtpPort !== undefined)
      data.smtpPort = Number(body.smtpPort) || existing.smtpPort;
    if (typeof body.smtpSecure === "boolean")
      data.smtpSecure = body.smtpSecure;
    if (typeof body.smtpUser === "string" && body.smtpUser.trim())
      data.smtpUser = body.smtpUser.trim();
    const effectiveHost =
      typeof data.smtpHost === "string" ? data.smtpHost : existing.smtpHost;
    const normalizedNewPass =
      typeof body.smtpPass === "string" && body.smtpPass.length > 0
        ? normalizeSmtpPassword(body.smtpPass, existing.provider, effectiveHost)
        : null;
    if (normalizedNewPass !== null && normalizedNewPass.length > 0) {
      data.smtpPass = encryptSecret(normalizedNewPass);
      data.lastError = null;
    }
    if (body.imapHost !== undefined)
      data.imapHost = String(body.imapHost || "").trim() || null;
    if (body.imapPort !== undefined)
      data.imapPort = Number(body.imapPort) || 993;
    if (typeof body.imapEnabled === "boolean")
      data.imapEnabled = body.imapEnabled;
    if (body.dailyCap !== undefined) {
      const defaultMailboxCap = Math.min(
        HIGH_VOLUME_DAILY_CAP_THRESHOLD,
        user.plan.maxPerMailboxDailyCap
      );
      const nextDailyCap = Math.max(
        1,
        Math.min(
          user.plan.maxPerMailboxDailyCap,
          Number(body.dailyCap) || defaultMailboxCap
        )
      );
      if (
        nextDailyCap > HIGH_VOLUME_DAILY_CAP_THRESHOLD &&
        body?.acceptHighVolumeRisk !== true
      ) {
        return NextResponse.json(
          {
            error:
              "You must accept the high-volume sending risk terms before setting a daily cap above 80 emails/day.",
          },
          { status: 400 }
        );
      }
      data.dailyCap = nextDailyCap;
    }
    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
    }

    const smtpSettingsChanged =
      (typeof body.smtpHost === "string" && body.smtpHost.trim().length > 0) ||
      body.smtpPort !== undefined ||
      typeof body.smtpSecure === "boolean" ||
      (typeof body.smtpUser === "string" && body.smtpUser.trim().length > 0) ||
      (typeof body.smtpPass === "string" && body.smtpPass.length > 0);
    const enablingMailbox = body.isActive === true && !existing.isActive;

    if (smtpSettingsChanged || enablingMailbox) {
      const effectivePort =
        typeof data.smtpPort === "number" ? data.smtpPort : existing.smtpPort;
      const effectiveSecure =
        typeof data.smtpSecure === "boolean"
          ? data.smtpSecure
          : existing.smtpSecure;
      const effectiveUser =
        typeof data.smtpUser === "string" ? data.smtpUser : existing.smtpUser;
      const effectivePass =
        normalizedNewPass !== null
          ? normalizedNewPass
          : normalizeSmtpPassword(
              safeDecrypt(existing.smtpPass) || "",
              existing.provider,
              effectiveHost
            );

      if (!effectivePass) {
        return NextResponse.json(
          { error: "SMTP password / App Password is required." },
          { status: 400 }
        );
      }

      const smtpCheck = await testSmtpConnection({
        smtpHost: effectiveHost,
        smtpPort: effectivePort,
        smtpSecure: effectiveSecure,
        smtpUser: effectiveUser,
        smtpPass: effectivePass,
      });

      if (!smtpCheck.ok) {
        const error = isPermanentSmtpAuthError(smtpCheck.error)
          ? formatSmtpAuthHint(existing.provider, smtpCheck.error || "")
          : `SMTP connection failed: ${smtpCheck.error || "unable to connect"}`;
        await db.outboundMailbox.update({
          where: { id: existing.id },
          data: { lastError: error.slice(0, 220) },
        });
        return NextResponse.json({ error }, { status: 400 });
      }

      data.lastVerifiedAt = new Date();
      data.lastError = null;
    }

    const updated = await db.outboundMailbox.update({
      where: { id: existing.id },
      data,
      select: {
        id: true,
        label: true,
        fromName: true,
        fromAddress: true,
        dailyCap: true,
        isActive: true,
      },
    });
    invalidateMailboxTransporter(existing.id);

    return NextResponse.json({ success: true, mailbox: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update mailbox" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing mailbox id" }, { status: 400 });
  }
  const res = await db.outboundMailbox.deleteMany({
    where: { id, userId: user.id },
  });
  invalidateMailboxTransporter(id);
  if (res.count === 0) {
    return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
