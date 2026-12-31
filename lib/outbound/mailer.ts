import nodemailer from "nodemailer";
import { db } from "@/lib/db";
import { safeDecrypt } from "@/lib/crypto";

export type MailboxProvider =
  | "gmail"
  | "spacemail"
  | "privateemail"
  | "zoho"
  | "fastmail"
  | "custom"
  | "outlook";

export interface MailboxPreset {
  id: MailboxProvider;
  label: string;
  shortLabel: string;
  passwordLabel: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
  tip: string;
  steps?: string[];
  helpUrl?: string;
  helpLinkText?: string;
  secondaryHelpUrl?: string;
  secondaryHelpText?: string;
  workspaceTip?: string;
  hidden?: boolean;
}

export const MAILBOX_PRESETS: Record<MailboxProvider, MailboxPreset> = {
  gmail: {
    id: "gmail",
    label: "Gmail / Google Workspace",
    shortLabel: "Gmail",
    passwordLabel: "16-char Google App Password",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "imap.gmail.com",
    imapPort: 993,
    tip: "Enable 2-Step Verification and generate a 16-character Google App Password (spaces between the 4-character groups are removed automatically).",
    steps: [
      "Turn ON 2-Step Verification in Google Security (Google hides App Passwords until 2FA is enabled).",
      "Open Google App Passwords below — if it redirects, search \"App passwords\" in the top bar of your Google Account.",
      "Enter \"outbound.ing\" as the App name, click Create, and paste the 16-character password below — any spaces between the 4-character groups are removed automatically.",
    ],
    secondaryHelpUrl: "https://myaccount.google.com/security",
    secondaryHelpText: "1. Enable 2-Step Verification",
    helpUrl: "https://myaccount.google.com/apppasswords",
    helpLinkText: "2. Open Google App Passwords",
    workspaceTip:
      "Using Google Workspace? If App Passwords says unavailable, enable \"Allow users to turn on 2-Step Verification\" under admin.google.com → Security → Authentication.",
  },
  spacemail: {
    id: "spacemail",
    label: "Spacemail (Spaceship)",
    shortLabel: "Spacemail",
    passwordLabel: "Spacemail Mailbox Password",
    smtpHost: "mail.spacemail.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "mail.spacemail.com",
    imapPort: 993,
    tip: "Spaceship Spacemail works out of the box — enter your Spacemail mailbox password (not your Spaceship login).",
    steps: [
      "Enter your full Spacemail address (e.g. you@yourdomain.com).",
      "Paste your Spacemail mailbox password (not your main Spaceship account login). IMAP/SMTP is enabled by default.",
    ],
  },
  privateemail: {
    id: "privateemail",
    label: "Namecheap Private Email",
    shortLabel: "Namecheap",
    passwordLabel: "Mailbox Password",
    smtpHost: "mail.privateemail.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "mail.privateemail.com",
    imapPort: 993,
    tip: "Namecheap Private Email works out of the box — use your full email address and mailbox password.",
    steps: [
      "Enter your full Private Email address (e.g. you@yourdomain.com).",
      "Paste your email mailbox password (make sure third-party app access is on in Private Email webmail settings).",
    ],
  },
  zoho: {
    id: "zoho",
    label: "Zoho Mail",
    shortLabel: "Zoho",
    passwordLabel: "Zoho App-Specific Password",
    smtpHost: "smtp.zoho.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "imap.zoho.com",
    imapPort: 993,
    tip: "Enable IMAP Access in Zoho Mail settings and paste an App-Specific Password.",
    steps: [
      "In Zoho Mail → Settings → Mail Accounts → IMAP Access, turn IMAP ON.",
      "In Zoho Accounts → Security → App Passwords, generate a new password and paste it below.",
    ],
  },
  fastmail: {
    id: "fastmail",
    label: "Fastmail",
    shortLabel: "Fastmail",
    passwordLabel: "Fastmail App Password",
    smtpHost: "smtp.fastmail.com",
    smtpPort: 465,
    smtpSecure: true,
    imapHost: "imap.fastmail.com",
    imapPort: 993,
    tip: "Create an App Password in Fastmail under Settings → Privacy & Security → Integrations.",
    steps: [
      "Go to Fastmail Settings → Privacy & Security → Integrations → New App Password.",
      "Select \"SMTP\" & \"IMAP\" access, create it, and paste the generated password below.",
    ],
  },
  custom: {
    id: "custom",
    label: "Custom SMTP / IMAP",
    shortLabel: "Custom",
    passwordLabel: "SMTP / App Password",
    smtpHost: "",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "",
    imapPort: 993,
    tip: "Works with MXroute, Migadu, Purelymail, cPanel, or Microsoft 365 business (SMTP AUTH). Personal @hotmail.com / @outlook.com accounts block SMTP passwords.",
  },
  outlook: {
    id: "outlook",
    label: "Outlook / Microsoft 365",
    shortLabel: "Outlook",
    passwordLabel: "App Password",
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpSecure: false,
    imapHost: "outlook.office365.com",
    imapPort: 993,
    tip: "Requires Microsoft 365 business with SMTP AUTH enabled. Personal @hotmail.com / @outlook.com accounts block password login.",
    hidden: true,
  },
};

export interface DecryptedMailbox {
  id: string;
  userId: string;
  label: string;
  fromName: string;
  fromAddress: string;
  replyTo: string | null;
  provider: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  imapHost: string | null;
  imapPort: number;
  imapEnabled: boolean;
  dailyCap: number;
  isActive: boolean;
}

export interface PublicMailboxInfo {
  id: string;
  label: string;
  fromName: string;
  fromAddress: string;
  replyTo: string | null;
  provider: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  imapHost: string | null;
  imapPort: number;
  imapEnabled: boolean;
  dailyCap: number;
  isActive: boolean;
  lastVerifiedAt: Date | null;
  lastError: string | null;
  createdAt: Date;
}

export interface SendMailParams {
  to: string;
  subject: string;
  body: string;
  replyTo?: string;
  inReplyTo?: string;
  references?: string;
}

export interface SendMailResult {
  messageId: string | null;
  senderMailbox: string;
  senderMailboxId: string;
}

const NATURAL_OPTOUT_LINE =
  "If this isn't relevant, just reply and let me know — I won't reach out again.";

const transporterPool = new Map<string, nodemailer.Transporter>();

export function invalidateMailboxTransporter(mailboxId: string): void {
  const existing = transporterPool.get(mailboxId);
  if (existing) {
    try {
      existing.close();
    } catch {
      // ignore close errors
    }
    transporterPool.delete(mailboxId);
  }
}

export async function getUserMailboxes(userId: string): Promise<PublicMailboxInfo[]> {
  return db.outboundMailbox.findMany({
    where: { userId },
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      label: true,
      fromName: true,
      fromAddress: true,
      replyTo: true,
      provider: true,
      smtpHost: true,
      smtpPort: true,
      smtpSecure: true,
      smtpUser: true,
      imapHost: true,
      imapPort: true,
      imapEnabled: true,
      dailyCap: true,
      isActive: true,
      lastVerifiedAt: true,
      lastError: true,
      createdAt: true,
    },
  });
}

export function normalizeSmtpPassword(
  rawPass: string,
  provider?: string,
  smtpHost?: string
): string {
  const isGoogle =
    provider === "gmail" ||
    Boolean(smtpHost && /(^|\.)(gmail|googlemail)\.com$/i.test(smtpHost.trim()));
  if (isGoogle) {
    return rawPass.replace(/\s+/g, "");
  }
  return rawPass;
}

export async function getDecryptedUserMailboxes(
  userId: string,
  options?: { onlyActive?: boolean; onlyImap?: boolean }
): Promise<DecryptedMailbox[]> {
  const rows = await db.outboundMailbox.findMany({
    where: {
      userId,
      ...(options?.onlyActive !== false ? { isActive: true } : {}),
      ...(options?.onlyImap ? { imapEnabled: true, imapHost: { not: null } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });

  const out: DecryptedMailbox[] = [];
  for (const r of rows) {
    const rawPass = safeDecrypt(r.smtpPass);
    if (!rawPass) continue;
    const pass = normalizeSmtpPassword(rawPass, r.provider, r.smtpHost);
    out.push({
      id: r.id,
      userId: r.userId,
      label: r.label,
      fromName: r.fromName,
      fromAddress: r.fromAddress,
      replyTo: r.replyTo,
      provider: r.provider,
      smtpHost: r.smtpHost,
      smtpPort: r.smtpPort,
      smtpSecure: r.smtpSecure,
      smtpUser: r.smtpUser,
      smtpPass: pass,
      imapHost: r.imapHost,
      imapPort: r.imapPort,
      imapEnabled: r.imapEnabled,
      dailyCap: r.dailyCap,
      isActive: r.isActive,
    });
  }
  return out;
}

function createTransportConfig(cfg: {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
}, pooled: boolean) {
  const secure = cfg.smtpSecure ?? cfg.smtpPort === 465;
  return {
    pool: pooled,
    ...(pooled ? { maxConnections: 2, maxMessages: 50 } : {}),
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure,
    requireTLS: !secure && cfg.smtpPort === 587,
    family: 4,
    auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  };
}

function getOrCreateTransporter(cfg: DecryptedMailbox): nodemailer.Transporter {
  const existing = transporterPool.get(cfg.id);
  if (existing) return existing;
  const transporter = nodemailer.createTransport(createTransportConfig(cfg, true));
  transporterPool.set(cfg.id, transporter);
  return transporter;
}

const PERMANENT_SMTP_AUTH_RE =
  /535[- ]|5\.7\.8|invalid login|badcredentials|username and password not accepted|authentication failed|incorrect authentication data|application-specific password required/i;

export function isPermanentSmtpAuthError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "string") {
    return PERMANENT_SMTP_AUTH_RE.test(err);
  }
  if (typeof err === "object") {
    const obj = err as { code?: unknown; responseCode?: unknown; message?: unknown; response?: unknown };
    if (obj.code === "EAUTH" || obj.responseCode === 535) return true;
    const text = [
      typeof obj.message === "string" ? obj.message : "",
      typeof obj.response === "string" ? obj.response : "",
    ]
      .filter(Boolean)
      .join(" ");
    if (text && PERMANENT_SMTP_AUTH_RE.test(text)) return true;
  }
  return false;
}

export function formatSmtpAuthHint(provider: string, rawMsg: string): string {
  const clean = (rawMsg || "").replace(/\s+/g, " ").trim();
  if (provider === "gmail" || /gsmtp|google\.com\/mail/i.test(clean)) {
    return "Gmail rejected the SMTP login (535 BadCredentials). Enable 2-Step Verification and use a 16-character Google App Password (not your regular Google password).";
  }
  const snippet = clean ? `: ${clean.slice(0, 140)}` : "";
  return `SMTP authentication failed${snippet}`.slice(0, 200);
}

export async function testSmtpConnection(cfg: {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
}): Promise<{ ok: boolean; error?: string }> {
  const transporter = nodemailer.createTransport(createTransportConfig(cfg, false));
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg.slice(0, 220) };
  } finally {
    try {
      transporter.close();
    } catch {
      // ignore
    }
  }
}

function bodyToHtml(body: string, senderName: string): string {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<div style="margin:0 0 12px;">${p.replace(/\n/g, "<br>")}</div>`)
    .join("");

  const optOutBlock = `<div style="margin:0;">${NATURAL_OPTOUT_LINE}</div>`;
  const includeAddress =
    process.env.OUTBOUND_INCLUDE_ADDRESS === "true" &&
    Boolean(process.env.OUTBOUND_SENDER_ADDRESS);
  const addressBlock = includeAddress
    ? `<div style="margin:8px 0 0;">${senderName} &mdash; ${process.env.OUTBOUND_SENDER_ADDRESS}</div>`
    : "";

  return `<div dir="ltr">${paragraphs}${optOutBlock}${addressBlock}</div>`;
}

function bodyToPlainText(body: string, senderName: string): string {
  const includeAddress =
    process.env.OUTBOUND_INCLUDE_ADDRESS === "true" &&
    Boolean(process.env.OUTBOUND_SENDER_ADDRESS);
  const addressLine = includeAddress
    ? `\n${senderName} — ${process.env.OUTBOUND_SENDER_ADDRESS}`
    : "";
  return `${body.replace(/&#46;/g, " .")}\n\n${NATURAL_OPTOUT_LINE}${addressLine}`;
}

export async function sendOutboundEmail(
  params: SendMailParams,
  cfg: DecryptedMailbox
): Promise<SendMailResult> {
  let transporter = getOrCreateTransporter(cfg);

  const MAX_ATTEMPTS = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const info = await transporter.sendMail({
        from: `"${cfg.fromName.replace(/"/g, "")}" <${cfg.fromAddress}>`,
        to: params.to,
        replyTo: params.replyTo || cfg.replyTo || undefined,
        subject: params.subject,
        inReplyTo: params.inReplyTo || undefined,
        references: params.references || params.inReplyTo || undefined,
        text: bodyToPlainText(params.body, cfg.fromName),
        html: bodyToHtml(params.body, cfg.fromName),
      });
      return {
        messageId: info?.messageId || null,
        senderMailbox: cfg.fromAddress,
        senderMailboxId: cfg.id,
      };
    } catch (err: unknown) {
      lastError = err;
      invalidateMailboxTransporter(cfg.id);
      if (isPermanentSmtpAuthError(err)) {
        throw err;
      }
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        transporter = getOrCreateTransporter(cfg);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("SMTP sending failed after retries.");
}
