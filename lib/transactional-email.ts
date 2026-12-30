import nodemailer, { type Transporter } from "nodemailer";

let cachedTransporter: Transporter | null = null;

export function isBrevoConfigured(): boolean {
  return Boolean(
    process.env.BREVO_SMTP_USER?.trim() && process.env.BREVO_SMTP_PASS?.trim()
  );
}

function getTransporter(): Transporter {
  if (!cachedTransporter) {
    const user = process.env.BREVO_SMTP_USER?.trim();
    const pass = process.env.BREVO_SMTP_PASS?.trim();
    if (!user || !pass) {
      throw new Error(
        "BREVO_SMTP_USER and BREVO_SMTP_PASS must be set to send transactional emails via Brevo."
      );
    }
    const host = process.env.BREVO_SMTP_HOST?.trim() || "smtp-relay.brevo.com";
    const port = process.env.BREVO_SMTP_PORT
      ? Number(process.env.BREVO_SMTP_PORT)
      : 587;
    const secure = process.env.BREVO_SMTP_SECURE
      ? process.env.BREVO_SMTP_SECURE === "true"
      : port === 465;

    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: !secure && port === 587,
      auth: { user, pass },
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 25_000,
    });
  }
  return cachedTransporter;
}

function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.AUTH_URL ||
    "https://outbound.ing"
  ).replace(/\/+$/, "");
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBrandedEmail(opts: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:28px 0 8px;">
          <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#10b981;color:#09090b;font-weight:600;font-size:14px;text-decoration:none;padding:12px 24px;border-radius:10px;">
            ${escapeHtml(opts.ctaLabel)}
          </a>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#09090b;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#111115;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:32px;">
          <tr>
            <td>
              <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#f4f4f5;margin-bottom:24px;">
                outbound<span style="color:#10b981;">.ing</span>
              </div>
              <h1 style="margin:0 0 14px;font-size:22px;font-weight:700;color:#ffffff;line-height:1.3;">
                ${escapeHtml(opts.heading)}
              </h1>
              <div style="font-size:14px;line-height:1.65;color:#d4d4d8;">
                ${opts.bodyHtml}
              </div>
              ${ctaBlock}
              <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:28px 0 18px;" />
              <p style="margin:0;font-size:12px;color:#71717a;line-height:1.5;">
                ${opts.footerNote ? escapeHtml(opts.footerNote) + " " : ""}You received this email because of activity on your outbound.ing account.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}): Promise<{ sent: boolean; messageId?: string; skippedReason?: string }> {
  if (!isBrevoConfigured()) {
    console.warn(
      `[Brevo] Skipped email "${params.subject}" to ${params.to} — BREVO_SMTP_USER/PASS not configured.`
    );
    return { sent: false, skippedReason: "not_configured" };
  }

  const fromName = process.env.BREVO_FROM_NAME?.trim() || "outbound.ing";
  const fromAddress =
    process.env.BREVO_FROM_ADDRESS?.trim() || "notifications@outbound.ing";
  const replyTo =
    params.replyTo ||
    process.env.BREVO_REPLY_TO?.trim() ||
    "support@outbound.ing";

  const info = await getTransporter().sendMail({
    from: `"${fromName.replace(/"/g, "")}" <${fromAddress}>`,
    to: params.to,
    replyTo,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });

  return { sent: true, messageId: info?.messageId };
}

export async function sendWelcomeEmail(opts: {
  to: string;
  name?: string | null;
}) {
  const appUrl = getAppUrl();
  const displayName = opts.name?.trim() || "there";
  const subject = "Welcome to outbound.ing";
  const text = [
    `Hi ${displayName},`,
    "",
    "Welcome to outbound.ing — your domain outbound engine is ready.",
    "",
    "Quick start:",
    `1. Add your domains: ${appUrl}/dashboard/portfolio`,
    `2. Connect your sending mailbox: ${appUrl}/dashboard/mailboxes`,
    `3. Launch your first campaign: ${appUrl}/dashboard`,
    "",
    "Need help? Just reply to this email.",
    "",
    "— The outbound.ing team",
  ].join("\n");

  const html = renderBrandedEmail({
    preheader: "Your domain outbound engine is ready.",
    heading: `Welcome, ${displayName}!`,
    bodyHtml: `
      <p style="margin:0 0 14px;">Your <strong>outbound.ing</strong> workspace is live and ready to turn your domain portfolio into direct end-user conversations.</p>
      <p style="margin:0 0 8px;"><strong>Recommended 3-step setup:</strong></p>
      <ol style="margin:0 0 8px;padding-left:20px;">
        <li style="margin-bottom:6px;">Add your domains under <a href="${escapeHtml(appUrl)}/dashboard/portfolio" style="color:#34d399;text-decoration:none;">Portfolio</a> (or sync Afternic &amp; Spaceship on Starter/Pro).</li>
        <li style="margin-bottom:6px;">Connect &amp; test a sending mailbox under <a href="${escapeHtml(appUrl)}/dashboard/mailboxes" style="color:#34d399;text-decoration:none;">Mailboxes</a>.</li>
        <li>Launch your first 8-scope buyer discovery campaign from the <a href="${escapeHtml(appUrl)}/dashboard" style="color:#34d399;text-decoration:none;">Dashboard</a>.</li>
      </ol>
    `,
    ctaLabel: "Open Dashboard",
    ctaUrl: `${appUrl}/dashboard`,
  });

  return sendTransactionalEmail({ to: opts.to, subject, text, html });
}

export async function sendPasswordResetEmail(opts: {
  to: string;
  name?: string | null;
  resetUrl: string;
}) {
  const displayName = opts.name?.trim() || "there";
  const subject = "Reset your outbound.ing password";
  const text = [
    `Hi ${displayName},`,
    "",
    "We received a request to reset your outbound.ing password.",
    `Click the link below (valid for 1 hour):`,
    opts.resetUrl,
    "",
    "If you didn't request this, you can safely ignore this email.",
    "",
    "— The outbound.ing team",
  ].join("\n");

  const html = renderBrandedEmail({
    preheader: "Reset link valid for 1 hour.",
    heading: "Reset your password",
    bodyHtml: `
      <p style="margin:0 0 14px;">Hi ${escapeHtml(displayName)}, we received a request to reset the password for your outbound.ing account.</p>
      <p style="margin:0 0 14px;">This link expires in <strong>1 hour</strong>. If you did not request a password reset, you can safely ignore this email.</p>
      <p style="margin:12px 0 0;font-size:12px;color:#a1a1aa;word-break:break-all;">Or copy and paste this URL:<br/>${escapeHtml(opts.resetUrl)}</p>
    `,
    ctaLabel: "Reset Password",
    ctaUrl: opts.resetUrl,
  });

  return sendTransactionalEmail({ to: opts.to, subject, text, html });
}

export async function sendSubscriptionUpgradedEmail(opts: {
  to: string;
  name?: string | null;
  planName: string;
  priceMonthly: number;
}) {
  const appUrl = getAppUrl();
  const displayName = opts.name?.trim() || "there";
  const subject = `You're now on outbound.ing ${opts.planName}`;
  const text = [
    `Hi ${displayName},`,
    "",
    `Your outbound.ing ${opts.planName} plan ($${opts.priceMonthly}/mo) is now active.`,
    "",
    "You now have access to Afternic & Spaceship SellerHub API sync, 24/7 Portfolio Autopilot, multi-mailbox rotation, and higher daily send limits.",
    "",
    `Manage your plan anytime: ${appUrl}/dashboard/billing`,
    "",
    "— The outbound.ing team",
  ].join("\n");

  const html = renderBrandedEmail({
    preheader: `Your ${opts.planName} plan ($${opts.priceMonthly}/mo) is active.`,
    heading: `${opts.planName} plan activated`,
    bodyHtml: `
      <p style="margin:0 0 14px;">Hi ${escapeHtml(displayName)}, thanks for upgrading! Your <strong>${escapeHtml(opts.planName)}</strong> subscription (<strong>$${opts.priceMonthly}/mo</strong>) is now live.</p>
      <p style="margin:0;">Unlocked immediately: <strong>Afternic &amp; Spaceship SellerHub API sync</strong>, <strong>24/7 Portfolio Autopilot</strong>, mailbox rotation, and expanded daily sending limits.</p>
    `,
    ctaLabel: "Configure Integrations",
    ctaUrl: `${appUrl}/dashboard/integrations`,
  });

  return sendTransactionalEmail({ to: opts.to, subject, text, html });
}

export async function sendReplyDetectedEmail(opts: {
  to: string;
  name?: string | null;
  sellDomain: string;
  prospectDomain: string;
  prospectEmail: string;
  snippet?: string | null;
}) {
  const appUrl = getAppUrl();
  const displayName = opts.name?.trim() || "there";
  const cleanSnippet = (opts.snippet || "").trim().slice(0, 280);
  const subject = `New buyer reply for ${opts.sellDomain}`;
  const text = [
    `Hi ${displayName},`,
    "",
    `${opts.prospectEmail} (${opts.prospectDomain}) replied to your outbound pitch for ${opts.sellDomain}.`,
    "All scheduled follow-ups for this contact have been cancelled automatically.",
    ...(cleanSnippet ? ["", `Preview: "${cleanSnippet}"`] : []),
    "",
    `View campaign: ${appUrl}/dashboard`,
    "",
    "Reply directly inside your sending mailbox to keep the conversation going!",
  ].join("\n");

  const snippetHtml = cleanSnippet
    ? `<blockquote style="margin:16px 0;padding:12px 16px;border-left:3px solid #10b981;background:rgba(16,185,129,0.08);color:#e4e4e7;border-radius:0 8px 8px 0;">${escapeHtml(cleanSnippet)}</blockquote>`
    : "";

  const html = renderBrandedEmail({
    preheader: `${opts.prospectEmail} replied about ${opts.sellDomain}.`,
    heading: `New buyer reply for ${opts.sellDomain}`,
    bodyHtml: `
      <p style="margin:0 0 12px;"><strong>${escapeHtml(opts.prospectEmail)}</strong> (${escapeHtml(opts.prospectDomain)}) replied to your outreach for <strong>${escapeHtml(opts.sellDomain)}</strong>.</p>
      <p style="margin:0 0 8px;color:#a1a1aa;">Scheduled follow-ups for this contact were cancelled automatically. Reply directly from your sending mailbox to continue the deal.</p>
      ${snippetHtml}
    `,
    ctaLabel: "Open Campaigns",
    ctaUrl: `${appUrl}/dashboard`,
    footerNote: "Sent by outbound.ing reply detection.",
  });

  return sendTransactionalEmail({ to: opts.to, subject, text, html });
}

export interface WeeklyDigestDomainRow {
  domain: string;
  sent7d: number;
  replied7d: number;
  queued: number;
  status: string;
}

export interface WeeklyDigestPayload {
  to: string;
  name?: string | null;
  periodLabel: string;
  planName: string;
  sent7d: number;
  followUps7d: number;
  replied7d: number;
  bounced7d: number;
  discovered7d: number;
  replyRate: number;
  bounceRate: number;
  draftsAwaitingReview: number;
  mailboxErrors: number;
  activeDomains: number;
  autopilotEnabled: boolean;
  autopilotRemaining: number;
  nextDomainName?: string | null;
  topDomains: WeeklyDigestDomainRow[];
  unsubscribeUrl: string;
  isTest?: boolean;
}

/**
 * Editorial / brokerage-desk weekly dispatch email (light Swiss ledger aesthetic).
 * Deliberately distinct from dark alert templates — clean typography, hairline rules,
 * tabular numbers, zero emojis or hype copy.
 */
export async function sendWeeklyDigestEmail(payload: WeeklyDigestPayload) {
  const appUrl = getAppUrl();
  const displayName = payload.name?.trim() || "there";
  const prefix = payload.isTest ? "[TEST] " : "";
  const subject = `${prefix}Weekly dispatch — ${payload.sent7d} sent, ${payload.replied7d} ${
    payload.replied7d === 1 ? "reply" : "replies"
  } (${payload.periodLabel})`;

  const deskNotes: string[] = [];
  if (payload.draftsAwaitingReview > 0) {
    deskNotes.push(
      `${payload.draftsAwaitingReview} draft${
        payload.draftsAwaitingReview === 1 ? "" : "s"
      } waiting for your review before sending.`
    );
  }
  if (payload.mailboxErrors > 0) {
    deskNotes.push(
      `${payload.mailboxErrors} connected mailbox${
        payload.mailboxErrors === 1 ? " reported" : "es reported"
      } a connection error — check Mailboxes.`
    );
  }
  if (payload.autopilotEnabled) {
    deskNotes.push(
      payload.nextDomainName
        ? `Autopilot is active (${payload.autopilotRemaining} remaining in queue). Next up: ${payload.nextDomainName}.`
        : `Autopilot is active — ${payload.autopilotRemaining} domain${
            payload.autopilotRemaining === 1 ? "" : "s"
          } remaining in queue.`
    );
  }

  const textLines = [
    `OUTBOUND.ING — WEEKLY DISPATCH`,
    `${payload.periodLabel} · ${payload.planName} Plan`,
    ``,
    `Hi ${displayName},`,
    ``,
    `Here is your 7-day outbound ledger:`,
    `- Emails sent: ${payload.sent7d}`,
    `- Buyer replies: ${payload.replied7d} (${payload.replyRate}% reply rate)`,
    `- Follow-ups sent: ${payload.followUps7d}`,
    `- Bounces: ${payload.bounced7d} (${payload.bounceRate}%)`,
    `- Prospects discovered: ${payload.discovered7d}`,
    `- Active portfolio domains: ${payload.activeDomains}`,
  ];

  if (payload.topDomains.length > 0) {
    textLines.push(``, `CAMPAIGN ACTIVITY`);
    for (const d of payload.topDomains) {
      textLines.push(
        `- ${d.domain}: ${d.sent7d} sent, ${d.replied7d} replied, ${d.queued} queued (${d.status})`
      );
    }
  }

  if (deskNotes.length > 0) {
    textLines.push(``, `DESK NOTES`);
    for (const note of deskNotes) textLines.push(`- ${note}`);
  }

  textLines.push(
    ``,
    `Open dashboard: ${appUrl}/dashboard`,
    ``,
    `Manage preferences: ${appUrl}/dashboard/billing`,
    `Unsubscribe from weekly dispatch: ${payload.unsubscribeUrl}`
  );

  const ledgerRowsHtml =
    payload.topDomains.length > 0
      ? payload.topDomains
          .map(
            (row) => `
          <tr>
            <td style="padding:11px 0;border-bottom:1px solid #ececea;font-size:13px;font-weight:600;color:#111113;">
              ${escapeHtml(row.domain)}
              <div style="font-size:10px;font-weight:500;letter-spacing:0.06em;text-transform:uppercase;color:#71717a;margin-top:2px;">
                ${escapeHtml(row.status)}
              </div>
            </td>
            <td align="right" style="padding:11px 0;border-bottom:1px solid #ececea;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#18181b;font-variant-numeric:tabular-nums;">
              ${row.sent7d}
            </td>
            <td align="right" style="padding:11px 0;border-bottom:1px solid #ececea;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;font-weight:600;color:${
              row.replied7d > 0 ? "#059669" : "#71717a"
            };font-variant-numeric:tabular-nums;">
              ${row.replied7d}
            </td>
            <td align="right" style="padding:11px 0;border-bottom:1px solid #ececea;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#52525b;font-variant-numeric:tabular-nums;">
              ${row.queued}
            </td>
          </tr>`
          )
          .join("")
      : `<tr>
          <td colspan="4" style="padding:16px 0;font-size:13px;color:#71717a;">
            No active campaign sends recorded in this 7-day window.
          </td>
        </tr>`;

  const deskNotesHtml =
    deskNotes.length > 0
      ? `
        <div style="margin-top:28px;border-top:2px solid #09090b;padding-top:16px;">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#52525b;margin-bottom:10px;">
            Desk Notes
          </div>
          ${deskNotes
            .map(
              (n) =>
                `<p style="margin:0 0 8px;padding-left:12px;border-left:2px solid #059669;font-size:13px;line-height:1.55;color:#27272a;">${escapeHtml(
                  n
                )}</p>`
            )
            .join("")}
        </div>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#111113;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(
    `${payload.sent7d} emails sent, ${payload.replied7d} replies, ${payload.discovered7d} prospects discovered (${payload.periodLabel}).`
  )}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f1;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e2dd;">
          <!-- Masthead -->
          <tr>
            <td style="padding:28px 32px 20px;border-bottom:2px solid #09090b;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:18px;font-weight:700;letter-spacing:-0.03em;color:#09090b;">
                    outbound<span style="color:#059669;">.ing</span>
                  </td>
                  <td align="right" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;color:#71717a;">
                    Weekly Dispatch
                  </td>
                </tr>
              </table>
              <div style="margin-top:16px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#52525b;">
                ${escapeHtml(payload.periodLabel)} &nbsp;&middot;&nbsp; ${escapeHtml(
    payload.planName
  )} Plan${payload.isTest ? " &nbsp;&middot;&nbsp; TEST PREVIEW" : ""}
              </div>
              <h1 style="margin:8px 0 0;font-size:24px;font-weight:700;letter-spacing:-0.02em;line-height:1.22;color:#09090b;">
                Your 7-day outbound ledger, ${escapeHtml(displayName)}.
              </h1>
            </td>
          </tr>

          <!-- KPI Strip -->
          <tr>
            <td style="padding:0 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-bottom:1px solid #e2e2dd;">
                <tr>
                  <td width="25%" style="padding:20px 8px 20px 0;border-right:1px solid #ececea;vertical-align:top;">
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;">
                      Sent (7d)
                    </div>
                    <div style="margin-top:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;color:#09090b;font-variant-numeric:tabular-nums;">
                      ${payload.sent7d}
                    </div>
                    <div style="margin-top:2px;font-size:11px;color:#71717a;">
                      ${payload.discovered7d} found
                    </div>
                  </td>
                  <td width="25%" style="padding:20px 8px 20px 14px;border-right:1px solid #ececea;vertical-align:top;">
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;">
                      Replies
                    </div>
                    <div style="margin-top:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;color:#059669;font-variant-numeric:tabular-nums;">
                      ${payload.replied7d}
                    </div>
                    <div style="margin-top:2px;font-size:11px;color:#71717a;">
                      ${payload.replyRate}% rate
                    </div>
                  </td>
                  <td width="25%" style="padding:20px 8px 20px 14px;border-right:1px solid #ececea;vertical-align:top;">
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;">
                      Follow-ups
                    </div>
                    <div style="margin-top:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;color:#09090b;font-variant-numeric:tabular-nums;">
                      ${payload.followUps7d}
                    </div>
                    <div style="margin-top:2px;font-size:11px;color:#71717a;">
                      ${payload.activeDomains} domains
                    </div>
                  </td>
                  <td width="25%" style="padding:20px 0 20px 14px;vertical-align:top;">
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;">
                      Bounces
                    </div>
                    <div style="margin-top:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;color:${
                      payload.bounced7d > 0 ? "#b91c1c" : "#09090b"
                    };font-variant-numeric:tabular-nums;">
                      ${payload.bounced7d}
                    </div>
                    <div style="margin-top:2px;font-size:11px;color:#71717a;">
                      ${payload.bounceRate}% rate
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Campaign Ledger -->
          <tr>
            <td style="padding:26px 32px 30px;">
              <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#52525b;margin-bottom:8px;">
                Campaign Activity
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <thead>
                  <tr>
                    <th align="left" style="padding:0 0 8px;border-bottom:1px solid #09090b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;font-weight:600;">
                      Domain
                    </th>
                    <th align="right" style="padding:0 0 8px;border-bottom:1px solid #09090b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;font-weight:600;">
                      Sent
                    </th>
                    <th align="right" style="padding:0 0 8px;border-bottom:1px solid #09090b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;font-weight:600;">
                      Replies
                    </th>
                    <th align="right" style="padding:0 0 8px;border-bottom:1px solid #09090b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;font-weight:600;">
                      Queued
                    </th>
                  </tr>
                </thead>
                <tbody>
                  ${ledgerRowsHtml}
                </tbody>
              </table>

              ${deskNotesHtml}

              <div style="margin-top:28px;">
                <a href="${escapeHtml(appUrl)}/dashboard" style="display:inline-block;background:#09090b;color:#ffffff;font-size:13px;font-weight:600;letter-spacing:0.01em;text-decoration:none;padding:12px 22px;">
                  Open Campaigns &rarr;
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 32px;background:#fafaf8;border-top:1px solid #e2e2dd;font-size:11px;line-height:1.6;color:#71717a;">
              You receive this weekly dispatch on Mondays because you have an active outbound.ing account.
              <br />
              <a href="${escapeHtml(appUrl)}/dashboard/billing" style="color:#18181b;text-decoration:underline;">Email preferences</a>
              &nbsp;&middot;&nbsp;
              <a href="${escapeHtml(payload.unsubscribeUrl)}" style="color:#18181b;text-decoration:underline;">Unsubscribe from weekly dispatch</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return sendTransactionalEmail({
    to: payload.to,
    subject,
    text: textLines.join("\n"),
    html,
  });
}

function formatPlainTextHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br />");
}

function renderSupportLedgerEmail(opts: {
  preheader: string;
  label: string;
  heading: string;
  metaRows: Array<{ key: string; value: string }>;
  messageLabel: string;
  messageBody: string;
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
}): string {
  const metaHtml = opts.metaRows
    .map(
      (r) => `<tr>
        <td style="padding:4px 12px 4px 0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:#71717a;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(r.key)}
        </td>
        <td style="padding:4px 0;font-size:13px;color:#18181b;font-weight:500;">
          ${escapeHtml(r.value)}
        </td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f5f4;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border:1px solid #e2e2dd;">
          <!-- Header -->
          <tr>
            <td style="padding:20px 32px;border-bottom:1px solid #e2e2dd;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:16px;font-weight:700;letter-spacing:-0.02em;color:#09090b;">
                    outbound<span style="color:#059669;">.ing</span>
                  </td>
                  <td align="right" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;">
                    ${escapeHtml(opts.label)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:28px 32px;">
              <h1 style="margin:0 0 18px;font-size:20px;font-weight:700;letter-spacing:-0.02em;line-height:1.3;color:#09090b;">
                ${escapeHtml(opts.heading)}
              </h1>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:12px 16px;background:#fafaf8;border:1px solid #e2e2dd;margin-bottom:22px;">
                ${metaHtml}
              </table>

              <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;margin-bottom:8px;">
                ${escapeHtml(opts.messageLabel)}
              </div>
              <div style="padding:16px 18px;border-left:2px solid #059669;background:#fafaf8;font-size:14px;line-height:1.65;color:#18181b;">
                ${formatPlainTextHtml(opts.messageBody)}
              </div>

              <div style="margin-top:26px;">
                <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#09090b;color:#ffffff;font-size:13px;font-weight:600;letter-spacing:0.01em;text-decoration:none;padding:12px 22px;">
                  ${escapeHtml(opts.ctaLabel)} &rarr;
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 32px;background:#fafaf8;border-top:1px solid #e2e2dd;font-size:11px;line-height:1.6;color:#71717a;">
              ${escapeHtml(opts.footerNote)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendSupportTicketAdminEmail(params: {
  to: string;
  ticketId: string;
  shortId: string;
  subject: string;
  category: string;
  messageBody: string;
  userEmail: string;
  userName?: string | null;
  planName: string;
  isNewTicket: boolean;
}) {
  const appUrl = getAppUrl();
  const ticketUrl = `${appUrl}/dashboard/admin?tab=support&ticket=${encodeURIComponent(
    params.ticketId
  )}`;
  const actionLabel = params.isNewTicket ? "New ticket" : "New reply";
  const subject = `[Support #${params.shortId}] ${actionLabel}: ${params.subject}`;
  const senderLabel = params.userName
    ? `${params.userName} <${params.userEmail}>`
    : params.userEmail;

  const text = [
    `${actionLabel} on outbound.ing Support`,
    `Ticket: #${params.shortId}`,
    `Subject: ${params.subject}`,
    `Category: ${params.category}`,
    `From: ${senderLabel} (${params.planName} Plan)`,
    "",
    params.messageBody,
    "",
    `Reply in Admin Portal: ${ticketUrl}`,
  ].join("\n");

  const html = renderSupportLedgerEmail({
    preheader: `${senderLabel}: ${params.messageBody.slice(0, 90)}`,
    label: `Support Desk · #${params.shortId}`,
    heading: `${actionLabel}: ${params.subject}`,
    metaRows: [
      { key: "Ticket", value: `#${params.shortId}` },
      { key: "From", value: senderLabel },
      { key: "Plan", value: params.planName },
      { key: "Category", value: params.category },
    ],
    messageLabel: params.isNewTicket ? "Message" : "Latest reply from user",
    messageBody: params.messageBody,
    ctaLabel: "Open in Admin Portal",
    ctaUrl: ticketUrl,
    footerNote:
      "You are receiving this notification as an outbound.ing administrator. Reply directly in the Admin Portal so the message is saved to the ticket thread and emailed to the user.",
  });

  return sendTransactionalEmail({
    to: params.to,
    subject,
    text,
    html,
    replyTo: params.userEmail,
  });
}

export async function sendSupportReplyUserEmail(params: {
  to: string;
  userName?: string | null;
  ticketId: string;
  shortId: string;
  subject: string;
  category: string;
  status: string;
  replyBody: string;
}) {
  const appUrl = getAppUrl();
  const ticketUrl = `${appUrl}/dashboard/support?ticket=${encodeURIComponent(
    params.ticketId
  )}`;
  const displayName = params.userName?.trim() || "there";
  const subject = `Re: ${params.subject} [Ticket #${params.shortId}]`;

  const text = [
    `Hi ${displayName},`,
    "",
    `outbound.ing Support replied to your ticket #${params.shortId} (${params.subject}).`,
    `Status: ${params.status}`,
    "",
    params.replyBody,
    "",
    `View and reply in your dashboard: ${ticketUrl}`,
  ].join("\n");

  const html = renderSupportLedgerEmail({
    preheader: `Support reply on #${params.shortId}: ${params.replyBody.slice(0, 90)}`,
    label: `Support · #${params.shortId}`,
    heading: `Reply on: ${params.subject}`,
    metaRows: [
      { key: "Ticket", value: `#${params.shortId}` },
      { key: "Category", value: params.category },
      { key: "Status", value: params.status },
    ],
    messageLabel: "Reply from outbound.ing Support",
    messageBody: params.replyBody,
    ctaLabel: "View Ticket & Reply",
    ctaUrl: ticketUrl,
    footerNote:
      "You received this email because you opened a support ticket on outbound.ing. Open your dashboard to view the full conversation or send a follow-up reply.",
  });

  return sendTransactionalEmail({
    to: params.to,
    subject,
    text,
    html,
  });
}
