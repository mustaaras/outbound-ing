import tls from "tls";
import { db } from "@/lib/db";
import {
  getDecryptedUserMailboxes,
  invalidateMailboxTransporter,
  type DecryptedMailbox,
} from "@/lib/outbound/mailer";
import { sendReplyDetectedEmail } from "@/lib/transactional-email";

const IMAP_SYNC_INTERVAL_MS = Math.max(
  60_000,
  Number(process.env.OUTBOUND_IMAP_SYNC_INTERVAL_MS) || 5 * 60 * 1000
);
const IMAP_LOOKBACK_DAYS = Math.max(
  1,
  Number(process.env.OUTBOUND_IMAP_LOOKBACK_DAYS) || 14
);
const IMAP_MAX_UIDS = 80;
const IMAP_SESSION_TIMEOUT_MS = 25_000;

const EMAIL_EXTRACT_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}/g;
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const BOUNCE_SUBJECT_REGEX =
  /delivery status notification|undelivered mail|returned mail|failure notice|mail delivery failed|couldn'?t be delivered|delivery incomplete|address not found/i;

const BOUNCE_FROM_REGEX =
  /mailer-daemon|mail delivery subsystem|postmaster@|daemon@/i;

const OPTOUT_REGEX =
  /\b(stop|unsubscribe|opt[- ]?out|remove me|not interested|no thanks|don'?t reach out|do not contact|please remove)\b/i;

export interface ImapSyncStatus {
  lastSyncAt: string | null;
  isSyncing: boolean;
  bouncesFoundTotal: number;
  repliesFoundTotal: number;
  lastSummary: string | null;
  lastError: string | null;
  mailboxErrors: Record<string, string>;
}

export interface ImapSyncResult {
  skipped?: boolean;
  reason?: string;
  mailboxesChecked: number;
  bouncesFound: number;
  repliesFound: number;
  optOutsFound: number;
  errors: Record<string, string>;
}

interface UserImapEntry {
  lastSyncMs: number;
  status: ImapSyncStatus;
}

const globalForImap = globalThis as unknown as {
  __outboundingImapByUser?: Map<string, UserImapEntry>;
};

function getMap(): Map<string, UserImapEntry> {
  if (!globalForImap.__outboundingImapByUser) {
    globalForImap.__outboundingImapByUser = new Map();
  }
  return globalForImap.__outboundingImapByUser;
}

function getUserImapEntry(userId: string): UserImapEntry {
  const map = getMap();
  let entry = map.get(userId);
  if (!entry) {
    entry = {
      lastSyncMs: 0,
      status: {
        lastSyncAt: null,
        isSyncing: false,
        bouncesFoundTotal: 0,
        repliesFoundTotal: 0,
        lastSummary: null,
        lastError: null,
        mailboxErrors: {},
      },
    };
    map.set(userId, entry);
  }
  return entry;
}

export function getImapSyncStatusForUser(userId: string): ImapSyncStatus {
  return { ...getUserImapEntry(userId).status };
}

export function isBounceMessage(from: string, subject: string): boolean {
  return (
    BOUNCE_FROM_REGEX.test((from || "").trim()) ||
    BOUNCE_SUBJECT_REGEX.test((subject || "").trim())
  );
}

function isIgnoredSystemEmail(email: string, ownAddresses: Set<string>): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes("@")) return true;
  if (ownAddresses.has(clean)) return true;
  if (
    clean.startsWith("mailer-daemon@") ||
    clean.startsWith("postmaster@") ||
    clean.startsWith("daemon@")
  ) {
    return true;
  }
  if (clean.endsWith("@googlemail.com") || clean.endsWith("@google.com")) {
    return true;
  }
  return false;
}

function parseSingleEmail(val: string): string {
  const angle = val.match(/<([^>]+@[^>]+)>/);
  if (angle?.[1]) return angle[1].trim().toLowerCase();
  const plain = val.match(EMAIL_EXTRACT_REGEX);
  return plain?.[0]?.trim().toLowerCase() || "";
}

export function extractBouncedEmailsFromMessage(
  rawHeaders: string,
  rawBody: string,
  ownAddresses: Set<string>,
  knownTargets?: Set<string>
): string[] {
  const found = new Set<string>();
  const addIfValid = (addr: string) => {
    const clean = addr
      .trim()
      .toLowerCase()
      .replace(/^[<("']+|[>)"'.,;:]+$/g, "");
    if (!clean || isIgnoredSystemEmail(clean, ownAddresses)) return;
    found.add(clean);
  };

  const headers = rawHeaders || "";
  const body = rawBody || "";

  const xFailedRegex =
    /^X-Failed-Recipients:\s*([^\r\n]+(?:\r?\n[ \t]+[^\r\n]+)*)/gim;
  let m: RegExpExecArray | null;
  while ((m = xFailedRegex.exec(headers)) !== null) {
    const emails = m[1].match(EMAIL_EXTRACT_REGEX) || [];
    for (const em of emails) addIfValid(em);
  }

  const dsnRegex =
    /(?:Final|Original)-Recipient:\s*(?:rfc822\s*;\s*)?([^\r\n\s<>]+@[^\r\n\s<>]+)/gi;
  while ((m = dsnRegex.exec(`${headers}\n${body}`)) !== null) {
    addIfValid(m[1]);
  }

  const phraseRegex =
    /(?:address not found|couldn'?t be delivered to|message wasn'?t delivered to|failed to deliver to|delivery incomplete[^@\n]{0,60}|delivered to)\s*[:<]?\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24})/gi;
  while ((m = phraseRegex.exec(body)) !== null) {
    addIfValid(m[1]);
  }

  if (knownTargets && knownTargets.size > 0) {
    const all = `${headers}\n${body}`.match(EMAIL_EXTRACT_REGEX) || [];
    for (const em of all) {
      const clean = em.trim().toLowerCase();
      if (knownTargets.has(clean) && !isIgnoredSystemEmail(clean, ownAddresses)) {
        found.add(clean);
      }
    }
  }

  return Array.from(found);
}

/**
 * Marks matching outbound jobs (optionally scoped to userId) as bounced, cancels
 * follow-ups, marks email verification invalid, and adds to global suppression.
 */
export async function recordBouncedEmail(
  rawEmail: string,
  reason = "Hard bounce (Mail Delivery Subsystem)",
  userId?: string
): Promise<{ updatedJobs: number; campaignIds: string[] }> {
  const email = (rawEmail || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { updatedJobs: 0, campaignIds: [] };
  }

  await db.optOut.upsert({
    where: { email },
    update: { reason: reason.slice(0, 180) },
    create: { email, reason: reason.slice(0, 180), userId: userId || null },
  });

  const matchedJobs = await db.outboundJob.findMany({
    where: {
      targetEmail: { equals: email, mode: "insensitive" },
      status: { in: ["sent", "followed_up", "queued", "draft_ready", "pending"] },
      ...(userId ? { campaign: { userId } } : {}),
    },
    select: { id: true, campaignId: true, domainName: true },
  });

  if (matchedJobs.length === 0) {
    return { updatedJobs: 0, campaignIds: [] };
  }

  const now = new Date();
  await db.outboundJob.updateMany({
    where: { id: { in: matchedJobs.map((j) => j.id) } },
    data: {
      status: "bounced",
      followUpAt: null,
      emailVerificationStatus: "invalid",
      emailVerificationReason: reason.slice(0, 240),
      emailVerifiedAt: now,
      error: reason.slice(0, 240),
    },
  });

  const campaignIds = Array.from(new Set(matchedJobs.map((j) => j.campaignId)));
  for (const job of matchedJobs) {
    await db.outboundEvent
      .create({
        data: {
          campaignId: job.campaignId,
          level: "warning",
          scope: "bounce",
          message: `Hard bounce for ${email} (${job.domainName}) — cancelled follow-ups & added to suppression list.`,
        },
      })
      .catch(() => undefined);
  }

  return { updatedJobs: matchedJobs.length, campaignIds };
}

const SENDER_POLICY_BLOCK_REGEX =
  /appears suspicious and wasn'?t delivered|message blocked|550[- ]5\.7\.1[^\n]{0,120}(?:unsolicited|spam|suspicious|blocked|policy|bulk)|daily user sending quota exceeded|sending limit exceeded|reached a limit for sending mail|unusual rate of unsolicited|temporarily blocked from sending/i;

export function isSenderSidePolicyBlock(
  subject: string,
  rawBody: string
): boolean {
  const cleanBody = (rawBody || "")
    .replace(/=\r?\n/g, "")
    .replace(/=3D/gi, "=")
    .replace(/=20/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const combined = `${(subject || "").trim()} ${cleanBody}`;
  return SENDER_POLICY_BLOCK_REGEX.test(combined);
}

async function recordSenderPolicyBlock(params: {
  emails: string[];
  mailbox: DecryptedMailbox;
  userId: string;
  dsnDate: Date | null;
}): Promise<{ updatedJobs: number }> {
  const cleanEmails = Array.from(
    new Set(
      params.emails
        .map((e) => (e || "").trim().toLowerCase())
        .filter((e) => e.includes("@"))
    )
  );
  if (cleanEmails.length === 0) return { updatedJobs: 0 };

  const validDsnTime =
    params.dsnDate && !Number.isNaN(params.dsnDate.getTime())
      ? params.dsnDate.getTime()
      : null;

  const candidateJobs = await db.outboundJob.findMany({
    where: {
      OR: cleanEmails.map((em) => ({
        targetEmail: { equals: em, mode: "insensitive" as const },
      })),
      status: { in: ["sent", "followed_up"] },
      campaign: { userId: params.userId },
    },
    select: {
      id: true,
      campaignId: true,
      domainName: true,
      targetEmail: true,
      sentAt: true,
    },
  });

  const matchedJobs = candidateJobs.filter((j) => {
    if (validDsnTime !== null && j.sentAt) {
      if (j.sentAt.getTime() > validDsnTime + 10 * 60_000) {
        return false;
      }
    }
    return true;
  });

  if (matchedJobs.length === 0) return { updatedJobs: 0 };

  const blockReason =
    "Blocked by sender mail provider outbound spam filter (not an invalid recipient) — let mailbox rest 24–48h before retrying.";

  await db.outboundJob.updateMany({
    where: { id: { in: matchedJobs.map((j) => j.id) } },
    data: {
      status: "failed",
      followUpAt: null,
      error: blockReason,
    },
  });

  for (const job of matchedJobs) {
    await db.outboundEvent
      .create({
        data: {
          campaignId: job.campaignId,
          level: "error",
          scope: "bounce",
          message: `Outbound filter blocked delivery to ${job.targetEmail} (${job.domainName}) — prospect kept clean (not suppressed).`,
        },
      })
      .catch(() => undefined);
  }

  const nowMs = Date.now();
  const hasRecentSend = matchedJobs.some(
    (j) => j.sentAt && nowMs - j.sentAt.getTime() <= 12 * 60 * 60 * 1000
  );

  if (hasRecentSend) {
    const pauseNote =
      "Auto-paused: provider blocked outgoing mail as suspicious / rate-limited. Let this mailbox rest 24–48h before re-enabling.";
    invalidateMailboxTransporter(params.mailbox.id);
    await db.outboundMailbox
      .update({
        where: { id: params.mailbox.id },
        data: { isActive: false, lastError: pauseNote },
      })
      .catch(() => undefined);

    const remainingActive = await db.outboundMailbox.count({
      where: { userId: params.userId, isActive: true },
    });
    if (remainingActive === 0) {
      await db.outboundCampaign.updateMany({
        where: { userId: params.userId, status: "running" },
        data: { status: "paused" },
      });
      const primaryCampaignId = matchedJobs[0].campaignId;
      await db.outboundEvent
        .create({
          data: {
            campaignId: primaryCampaignId,
            level: "error",
            scope: "mailer",
            message: `Auto-paused mailbox ${params.mailbox.fromAddress} and active campaign(s) after provider outbound block. Let the mailbox rest 24–48h before resuming.`,
          },
        })
        .catch(() => undefined);
    }
  }

  return { updatedJobs: matchedJobs.length };
}

function quoteImapString(val: string): string {
  return `"${val.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function formatImapDate(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, "0");
  const mon = MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return `${day}-${mon}-${year}`;
}

interface ParsedMessageBlock {
  uid: string;
  headers: string;
  body: string;
}

function parseFetchResponse(raw: string): ParsedMessageBlock[] {
  const blocks: ParsedMessageBlock[] = [];
  const fetchStarts: number[] = [];
  const startRe = /\* \d+ FETCH \(/gi;
  let m: RegExpExecArray | null;
  while ((m = startRe.exec(raw)) !== null) {
    fetchStarts.push(m.index);
  }
  if (fetchStarts.length === 0) return blocks;

  for (let i = 0; i < fetchStarts.length; i++) {
    const chunk = raw.slice(fetchStarts[i], fetchStarts[i + 1] ?? raw.length);
    const uidMatch = chunk.match(/\bUID (\d+)\b/i);
    const uid = uidMatch?.[1] || "";
    if (!uid) continue;

    let headers = "";
    let body = "";

    const headerIdx = chunk.search(/BODY\[HEADER[^\]]*\]\s*\{\d+\}\r?\n/i);
    if (headerIdx !== -1) {
      const hMatch = chunk
        .slice(headerIdx)
        .match(/^BODY\[HEADER[^\]]*\]\s*\{(\d+)\}\r?\n/i);
      if (hMatch) {
        const len = Number(hMatch[1]);
        const dataStart = headerIdx + hMatch[0].length;
        headers = Buffer.from(chunk.slice(dataStart), "utf8")
          .subarray(0, len)
          .toString("utf8");
      }
    }

    const textIdx = chunk.search(/BODY\[TEXT[^\]]*\](?:<\d+>)?\s*\{\d+\}\r?\n/i);
    if (textIdx !== -1) {
      const tMatch = chunk
        .slice(textIdx)
        .match(/^BODY\[TEXT[^\]]*\](?:<\d+>)?\s*\{(\d+)\}\r?\n/i);
      if (tMatch) {
        const len = Number(tMatch[1]);
        const dataStart = textIdx + tMatch[0].length;
        body = Buffer.from(chunk.slice(dataStart), "utf8")
          .subarray(0, len)
          .toString("utf8");
      }
    }

    blocks.push({ uid, headers, body });
  }
  return blocks;
}

function getHeaderValue(headers: string, name: string): string {
  const unfolded = headers.replace(/\r?\n[ \t]+/g, " ");
  const re = new RegExp(`^${name}:\\s*(.+)$`, "im");
  const match = unfolded.match(re);
  return match?.[1]?.trim() || "";
}

class ImapSession {
  private socket: tls.TLSSocket | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private tagCounter = 0;
  private closed = false;
  private waiter: {
    tag: string;
    resolve: (raw: string) => void;
    reject: (err: Error) => void;
  } | null = null;
  private greetingWaiter: {
    resolve: () => void;
    reject: (err: Error) => void;
  } | null = null;

  async connect(host: string, port: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.destroy();
        reject(new Error(`IMAP connect timeout (${host}:${port})`));
      }, 10_000);

      this.greetingWaiter = {
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };

      const sock = tls.connect(
        { host, port, servername: host, rejectUnauthorized: true },
        () => {}
      );
      this.socket = sock;

      sock.on("data", (chunk: Buffer) => this.onData(chunk));
      sock.on("error", (err) => {
        const e = err instanceof Error ? err : new Error(String(err));
        if (this.greetingWaiter) {
          const gw = this.greetingWaiter;
          this.greetingWaiter = null;
          gw.reject(e);
        }
        if (this.waiter) {
          const w = this.waiter;
          this.waiter = null;
          w.reject(e);
        }
        this.destroy();
      });
      sock.on("close", () => {
        this.closed = true;
        if (this.greetingWaiter) {
          const gw = this.greetingWaiter;
          this.greetingWaiter = null;
          gw.reject(new Error("IMAP connection closed before greeting"));
        }
        if (this.waiter) {
          const w = this.waiter;
          this.waiter = null;
          w.reject(new Error("IMAP connection closed unexpectedly"));
        }
      });
    });
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);

    if (this.greetingWaiter) {
      const nl = this.buffer.indexOf("\n");
      if (nl !== -1) {
        const line = this.buffer.subarray(0, nl + 1).toString("utf8");
        this.buffer = this.buffer.subarray(nl + 1);
        const gw = this.greetingWaiter;
        this.greetingWaiter = null;
        if (/^\*\s+OK/i.test(line)) {
          gw.resolve();
        } else {
          gw.reject(new Error(`Unexpected IMAP greeting: ${line.trim()}`));
        }
      }
      return;
    }

    if (!this.waiter) return;

    const tag = this.waiter.tag;
    let offset = 0;
    while (offset < this.buffer.length) {
      const nl = this.buffer.indexOf(0x0a, offset);
      if (nl === -1) return;

      const lineBuf = this.buffer.subarray(offset, nl + 1);
      const lineStr = lineBuf.toString("utf8");
      const litMatch = lineStr.match(/\{(\d+)\}\r?\n$/);
      if (litMatch) {
        const literalLen = Number(litMatch[1]);
        const afterLiteral = nl + 1 + literalLen;
        if (this.buffer.length < afterLiteral) return;
        offset = afterLiteral;
        continue;
      }

      if (lineStr.startsWith(`${tag} `)) {
        const fullBuf = this.buffer.subarray(0, nl + 1);
        this.buffer = this.buffer.subarray(nl + 1);
        const w = this.waiter;
        this.waiter = null;
        const fullText = fullBuf.toString("utf8");
        if (/^(?:A\d+)\s+OK\b/i.test(lineStr)) {
          w.resolve(fullText);
        } else {
          w.reject(new Error(`IMAP command failed: ${lineStr.trim()}`));
        }
        return;
      }

      offset = nl + 1;
    }
  }

  command(cmd: string, timeoutMs = 12_000): Promise<string> {
    if (!this.socket || this.closed) {
      return Promise.reject(new Error("IMAP socket not connected"));
    }
    const tag = `A${String(++this.tagCounter).padStart(3, "0")}`;
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter?.tag === tag) {
          this.waiter = null;
          reject(new Error(`IMAP command timed out: ${cmd.split(" ")[0]}`));
        }
      }, timeoutMs);

      this.waiter = {
        tag,
        resolve: (raw) => {
          clearTimeout(timer);
          resolve(raw);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };

      this.socket!.write(`${tag} ${cmd}\r\n`);
    });
  }

  async logout(): Promise<void> {
    try {
      if (this.socket && !this.closed) {
        await this.command("LOGOUT", 3000).catch(() => undefined);
      }
    } finally {
      this.destroy();
    }
  }

  destroy(): void {
    this.closed = true;
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // ignore
      }
      this.socket = null;
    }
  }
}

export async function testImapConnection(cfg: {
  imapHost: string;
  imapPort: number;
  smtpUser: string;
  smtpPass: string;
}): Promise<{ ok: boolean; error?: string }> {
  const session = new ImapSession();
  const killTimer = setTimeout(() => session.destroy(), 15_000);
  try {
    await session.connect(cfg.imapHost, cfg.imapPort || 993);
    await session.command(
      `LOGIN ${quoteImapString(cfg.smtpUser)} ${quoteImapString(cfg.smtpPass)}`
    );
    await session.command("EXAMINE INBOX");
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg.slice(0, 220) };
  } finally {
    clearTimeout(killTimer);
    await session.logout();
  }
}

function resolveImapTarget(
  mb: DecryptedMailbox
): { host: string; port: number } | null {
  if (!mb.imapEnabled) return null;
  if (mb.imapHost?.trim()) {
    return { host: mb.imapHost.trim(), port: mb.imapPort || 993 };
  }
  const smtpHost = (mb.smtpHost || "").toLowerCase();
  if (
    smtpHost.includes("gmail.com") ||
    smtpHost.includes("googlemail.com") ||
    mb.smtpUser.toLowerCase().endsWith("@gmail.com")
  ) {
    return { host: "imap.gmail.com", port: mb.imapPort || 993 };
  }
  return null;
}

async function syncSingleMailbox(
  userId: string,
  mb: DecryptedMailbox,
  ownAddresses: Set<string>,
  activeTargets: Set<string>,
  replyEligibleTargets: Set<string>
): Promise<{ bouncesFound: number; repliesFound: number; optOutsFound: number }> {
  const target = resolveImapTarget(mb);
  if (!target) {
    return { bouncesFound: 0, repliesFound: 0, optOutsFound: 0 };
  }

  const session = new ImapSession();
  const sessionKill = setTimeout(() => session.destroy(), IMAP_SESSION_TIMEOUT_MS);
  let bouncesFound = 0;
  let repliesFound = 0;
  let optOutsFound = 0;

  try {
    await session.connect(target.host, target.port);
    await session.command(
      `LOGIN ${quoteImapString(mb.smtpUser)} ${quoteImapString(mb.smtpPass)}`
    );
    await session.command("EXAMINE INBOX");

    const sinceDate = new Date(
      Date.now() - IMAP_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
    );
    const searchRaw = await session.command(
      `UID SEARCH SINCE ${formatImapDate(sinceDate)}`
    );
    const searchLine =
      searchRaw.split(/\r?\n/).find((l) => /^\*\s+SEARCH/i.test(l)) || "";
    const uids = searchLine
      .replace(/^\*\s+SEARCH\s*/i, "")
      .trim()
      .split(/\s+/)
      .filter((u) => /^\d+$/.test(u))
      .slice(-IMAP_MAX_UIDS);

    if (uids.length === 0) {
      return { bouncesFound, repliesFound, optOutsFound };
    }

    const headerRaw = await session.command(
      `UID FETCH ${uids.join(",")} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT IN-REPLY-TO X-FAILED-RECIPIENTS DATE)])`,
      15_000
    );
    const msgs = parseFetchResponse(headerRaw);

    for (const msg of msgs) {
      const fromHeader = getHeaderValue(msg.headers, "From");
      const subject = getHeaderValue(msg.headers, "Subject");

      if (isBounceMessage(fromHeader, subject)) {
        let bouncedList = extractBouncedEmailsFromMessage(
          msg.headers,
          "",
          ownAddresses,
          activeTargets
        );
        let bodyParsed = "";
        if (
          bouncedList.length === 0 ||
          bouncedList.some((a) => activeTargets.has(a))
        ) {
          const bodyRaw = await session
            .command(`UID FETCH ${msg.uid} (BODY.PEEK[TEXT]<0.4096>)`, 8_000)
            .catch(() => "");
          bodyParsed = parseFetchResponse(bodyRaw)[0]?.body || "";
          if (bouncedList.length === 0) {
            bouncedList = extractBouncedEmailsFromMessage(
              msg.headers,
              bodyParsed,
              ownAddresses,
              activeTargets
            );
          }
        }

        const matchedTargets = bouncedList.filter((addr) =>
          activeTargets.has(addr)
        );
        if (matchedTargets.length === 0) continue;

        if (isSenderSidePolicyBlock(subject, bodyParsed)) {
          const rawDate = getHeaderValue(msg.headers, "Date");
          const parsedDate = rawDate ? new Date(rawDate) : null;
          const dsnDate =
            parsedDate && !Number.isNaN(parsedDate.getTime())
              ? parsedDate
              : null;
          const res = await recordSenderPolicyBlock({
            emails: matchedTargets,
            mailbox: mb,
            userId,
            dsnDate,
          });
          if (res.updatedJobs > 0) {
            bouncesFound += res.updatedJobs;
            for (const addr of matchedTargets) {
              activeTargets.delete(addr);
              replyEligibleTargets.delete(addr);
            }
          }
          continue;
        }

        for (const addr of matchedTargets) {
          const res = await recordBouncedEmail(
            addr,
            "Hard bounce (Mail Delivery Subsystem)",
            userId
          );
          if (res.updatedJobs > 0) {
            bouncesFound += res.updatedJobs;
            activeTargets.delete(addr);
            replyEligibleTargets.delete(addr);
          }
        }
        continue;
      }

      const senderEmail = parseSingleEmail(fromHeader);
      if (!senderEmail || !replyEligibleTargets.has(senderEmail)) continue;

      const bodyRaw = await session
        .command(`UID FETCH ${msg.uid} (BODY.PEEK[TEXT]<0.600>)`, 8_000)
        .catch(() => "");
      const snippet = (parseFetchResponse(bodyRaw)[0]?.body || "")
        .replace(/<[^>]+>/g, " ")
        .trim();

      const matchedJobs = await db.outboundJob.findMany({
        where: {
          targetEmail: { equals: senderEmail, mode: "insensitive" },
          status: { in: ["sent", "followed_up", "queued"] },
          campaign: { userId },
        },
        select: { id: true, campaignId: true, domainName: true, sellDomain: true },
      });
      if (matchedJobs.length === 0) {
        replyEligibleTargets.delete(senderEmail);
        continue;
      }

      const isOptOut =
        OPTOUT_REGEX.test(subject) ||
        (snippet.length > 0 && snippet.length <= 240 && OPTOUT_REGEX.test(snippet));
      const now = new Date();
      const jobIds = matchedJobs.map((j) => j.id);

      if (isOptOut) {
        await db.optOut.upsert({
          where: { email: senderEmail },
          update: { reason: "recipient opted out via email reply" },
          create: {
            email: senderEmail,
            reason: "recipient opted out via email reply",
            userId,
          },
        });
        await db.outboundJob.updateMany({
          where: { id: { in: jobIds } },
          data: {
            status: "skipped",
            repliedAt: now,
            followUpAt: null,
            error: "Recipient opted out via email reply",
          },
        });
        for (const job of matchedJobs) {
          await db.outboundEvent
            .create({
              data: {
                campaignId: job.campaignId,
                level: "warning",
                scope: "reply",
                message: `Opt-out detected from ${senderEmail} (${job.domainName}) — cancelled follow-ups.`,
              },
            })
            .catch(() => undefined);
        }
        optOutsFound += matchedJobs.length;
      } else {
        await db.outboundJob.updateMany({
          where: { id: { in: jobIds } },
          data: {
            status: "replied",
            repliedAt: now,
            followUpAt: null,
          },
        });
        for (const job of matchedJobs) {
          await db.outboundEvent
            .create({
              data: {
                campaignId: job.campaignId,
                level: "success",
                scope: "reply",
                message: `Reply detected from ${senderEmail} (${job.domainName}) — follow-ups cancelled!`,
              },
            })
            .catch(() => undefined);
        }
        const owner = await db.user.findUnique({
          where: { id: userId },
          select: { email: true, name: true },
        });
        if (owner?.email) {
          const primary = matchedJobs[0];
          void sendReplyDetectedEmail({
            to: owner.email,
            name: owner.name,
            sellDomain: primary.sellDomain || primary.domainName,
            prospectDomain: primary.domainName,
            prospectEmail: senderEmail,
            snippet,
          }).catch((err) => console.error("[Brevo] Reply alert failed:", err));
        }
        repliesFound += matchedJobs.length;
      }

      replyEligibleTargets.delete(senderEmail);
      activeTargets.delete(senderEmail);
    }

    return { bouncesFound, repliesFound, optOutsFound };
  } finally {
    clearTimeout(sessionKill);
    await session.logout();
  }
}

export async function syncUserMailboxesImap(
  userId: string,
  opts: { force?: boolean } = {}
): Promise<ImapSyncResult> {
  const entry = getUserImapEntry(userId);
  if (entry.status.isSyncing) {
    return {
      skipped: true,
      reason: "Sync already in progress",
      mailboxesChecked: 0,
      bouncesFound: 0,
      repliesFound: 0,
      optOutsFound: 0,
      errors: {},
    };
  }
  if (!opts.force && Date.now() - entry.lastSyncMs < IMAP_SYNC_INTERVAL_MS) {
    return {
      skipped: true,
      reason: "Throttled",
      mailboxesChecked: 0,
      bouncesFound: 0,
      repliesFound: 0,
      optOutsFound: 0,
      errors: {},
    };
  }

  const mailboxes = await getDecryptedUserMailboxes(userId, {
    onlyActive: true,
    onlyImap: true,
  });
  if (mailboxes.length === 0) {
    return {
      skipped: true,
      reason: "No IMAP mailboxes configured",
      mailboxesChecked: 0,
      bouncesFound: 0,
      repliesFound: 0,
      optOutsFound: 0,
      errors: {},
    };
  }

  entry.status.isSyncing = true;
  entry.lastSyncMs = Date.now();

  try {
    const jobs = await db.outboundJob.findMany({
      where: {
        targetEmail: { not: "" },
        status: { in: ["sent", "followed_up", "queued", "draft_ready", "pending"] },
        campaign: { userId },
      },
      select: { targetEmail: true, status: true },
    });

    const activeTargets = new Set<string>();
    const replyEligibleTargets = new Set<string>();
    for (const j of jobs) {
      const em = j.targetEmail.trim().toLowerCase();
      if (!em) continue;
      activeTargets.add(em);
      if (["sent", "followed_up", "queued"].includes(j.status)) {
        replyEligibleTargets.add(em);
      }
    }

    if (activeTargets.size === 0 && !opts.force) {
      entry.status.lastSyncAt = new Date().toISOString();
      entry.status.lastSummary = "No active jobs to check.";
      return {
        skipped: true,
        reason: "No active jobs",
        mailboxesChecked: 0,
        bouncesFound: 0,
        repliesFound: 0,
        optOutsFound: 0,
        errors: {},
      };
    }

    const ownAddresses = new Set<string>();
    for (const mb of mailboxes) {
      ownAddresses.add(mb.smtpUser.trim().toLowerCase());
      ownAddresses.add(mb.fromAddress.trim().toLowerCase());
    }

    let mailboxesChecked = 0;
    let bouncesFound = 0;
    let repliesFound = 0;
    let optOutsFound = 0;
    const errors: Record<string, string> = {};

    for (const mb of mailboxes) {
      if (!resolveImapTarget(mb)) continue;
      mailboxesChecked++;
      try {
        const res = await syncSingleMailbox(
          userId,
          mb,
          ownAddresses,
          activeTargets,
          replyEligibleTargets
        );
        bouncesFound += res.bouncesFound;
        repliesFound += res.repliesFound;
        optOutsFound += res.optOutsFound;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors[mb.fromAddress] = msg.slice(0, 200);
        await db.outboundMailbox
          .update({
            where: { id: mb.id },
            data: { lastError: `IMAP: ${msg.slice(0, 180)}` },
          })
          .catch(() => undefined);
      }
    }

    entry.status.lastSyncAt = new Date().toISOString();
    entry.status.bouncesFoundTotal += bouncesFound;
    entry.status.repliesFoundTotal += repliesFound + optOutsFound;
    entry.status.mailboxErrors = errors;
    entry.status.lastError =
      Object.keys(errors).length > 0 ? Object.values(errors)[0] : null;
    entry.status.lastSummary = `${mailboxesChecked} inbox(es) · ${bouncesFound} bounce(s), ${repliesFound} reply/replies, ${optOutsFound} opt-out(s)`;

    return {
      mailboxesChecked,
      bouncesFound,
      repliesFound,
      optOutsFound,
      errors,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    entry.status.lastError = msg.slice(0, 200);
    return {
      mailboxesChecked: 0,
      bouncesFound: 0,
      repliesFound: 0,
      optOutsFound: 0,
      errors: { global: msg },
    };
  } finally {
    entry.status.isSyncing = false;
  }
}

export async function syncAllActiveUsersImap(): Promise<void> {
  const activeUsers = await db.outboundCampaign.findMany({
    where: {
      jobs: {
        some: {
          targetEmail: { not: "" },
          status: { in: ["sent", "followed_up", "queued"] },
        },
      },
    },
    select: { userId: true },
    distinct: ["userId"],
  });

  for (const row of activeUsers) {
    await syncUserMailboxesImap(row.userId).catch(() => undefined);
  }
}
