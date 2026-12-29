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
