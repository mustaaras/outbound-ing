import dns from 'dns';
import net from 'net';
import { rankContactEmails } from '@/lib/outbound/scraper';

export type EmailVerificationStatus = 'valid' | 'catch_all' | 'mx_valid' | 'risky' | 'invalid';

export interface EmailVerificationResult {
    email: string;
    status: EmailVerificationStatus;
    deliverable: boolean;
    reason: string;
    method: 'syntax' | 'dns' | 'smtp' | 'zerobounce' | 'abstract' | 'reacher';
    mxHost?: string;
    isRole: boolean;
    isDisposable: boolean;
    isCatchAll: boolean;
}

export interface VerifierInfo {
    mode: string;
    externalProvider: string | null;
    port25Blocked: boolean;
    strictCatchAll: boolean;
}

// ---------------------------------------------------------------------------
// Layer 1 constants: Disposable domains, trap/sinkhole local parts, role names
// ---------------------------------------------------------------------------
const DISPOSABLE_DOMAINS = new Set<string>([
    'mailinator.com', 'mailinator.net', 'mailinator.org', 'mailinator2.com',
    'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz',
    'guerrillamail.de', 'guerrillamailblock.com', 'grr.la', 'sharklasers.com', 'pokemail.net', 'spam4.me',
    'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmailo.com', 'tempmail.net',
    'tmpmail.org', 'tmpmail.net', 'tempail.com', 'tempinbox.com', 'tempr.email', 'mytemp.email',
    '10minutemail.com', '10minutemail.net', '10minutemail.org', '10minemail.com', 'minutemail.com',
    'yopmail.com', 'yopmail.fr', 'yopmail.net', 'cool.fr.nf', 'jetable.fr.nf', 'nospam.ze.tc',
    'trashmail.com', 'trashmail.net', 'trashmail.org', 'trashmail.me', 'trash-mail.com', 'trash-mail.at',
    'dispostable.com', 'getnada.com', 'nada.email', 'getairmail.com', 'airmail.cc',
    'maildrop.cc', 'mailnesia.com', 'mailcatch.com', 'mailnull.com', 'mailscrap.com', 'mailmetrash.com',
    'mohmal.com', 'throwawaymail.com', 'throwaway.email', 'fakeinbox.com', 'fakemailgenerator.com',
    'burnermail.io', 'emailondeck.com', 'inboxbear.com', 'dropmail.me', 'harakirimail.com',
    'mintemail.com', 'spamgourmet.com', 'spamex.com', 'spamfree24.org', 'spambox.us',
    'crazymailing.com', 'discard.email', 'discardmail.com', 'meltmail.com', 'mytrashmail.com',
    'incognitomail.com', 'anonymbox.com', 'deadaddress.com', 'e4ward.com', 'filzmail.com',
    'gishpuppy.com', 'hidemail.de', 'kasmail.com', 'koszmail.pl', 'kurzepost.de',
    'mailexpire.com', 'mailforspam.com', 'mailin8r.com', 'mailmoat.com', 'mailsac.com',
    'nada.ltd', 'nowmymail.com', 'objectmail.com', 'ownmail.net', 'pookmail.com',
    'proxymail.eu', 'rcpt.at', 'recode.me', 'regbypass.com', 'safe-mail.net',
    'selfdestructingmail.com', 'shortmail.net', 'sneakemail.com', 'sogetthis.com', 'soodonims.com',
    'spamavert.com', 'spamherelots.com', 'spamhole.com', 'spaml.com', 'spammotel.com',
    'superrito.com', 'teleworm.us', 'thanksnospam.info', 'thisisnotmyrealemail.com', 'tmail.ws',
    'trbvm.com', 'wegwerfmail.de', 'wh4f.org', 'zehnminuten.de', 'zippymail.info',
]);

const SINKHOLE_LOCAL_PARTS = new Set<string>([
    'noreply', 'no-reply', 'no_reply', 'donotreply', 'do-not-reply', 'do_not_reply',
    'mailer-daemon', 'mailerdaemon', 'postmaster', 'hostmaster', 'abuse', 'dmca',
    'spam', 'spamtrap', 'trap', 'unsubscribe', 'bounce', 'bounces', 'null', 'devnull',
    'void', 'blackhole', 'example', 'test', 'root',
]);

const SINKHOLE_LOCAL_PART_REGEX =
    /(abuse|dmca|takedown|spamtrap|complaints?|phishing|no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|hostmaster|unsubscribe|bounces?|whois|registrar)/i;

const REGISTRAR_ABUSE_DOMAINS = new Set<string>([
    'markmonitor.com', 'cscglobal.com', 'cscdbs.com', 'safenames.net', 'comlaude.com',
    'corporatedomains.com', 'whoisguard.com', 'withheldforprivacy.com',
    'contactprivacy.com', 'domainsbyproxy.com', 'privacyguardian.org', 'redactedforprivacy.com',
]);

const ROLE_LOCAL_PARTS = new Set<string>([
    'info', 'hello', 'hi', 'contact', 'sales', 'support', 'admin', 'team',
    'office', 'press', 'marketing', 'billing', 'help', 'legal', 'privacy',
]);

const PARKED_MX_PATTERNS = [
    /^localhost$/i,
    /^127\./,
    /^0\.0\.0\.0$/,
    /\.invalid$/i,
    /(^|\.)parklogic\.com$/i,
    /(^|\.)bodis\.com$/i,
    /(^|\.)sedoparking\.com$/i,
    /(^|\.)hugedomains\.com$/i,
    /(^|\.)parkingcrew\.net$/i,
    /(^|\.)dan\.com$/i,
    /(^|\.)afternic\.com$/i,
];

const IP_OR_POLICY_BLOCK_REGEX =
    /(spamhaus|blocklist|blacklist|rbl|dnsbl|pbl|client host|policy|reputation|access denied|service unavailable|relaying|greylist|temporarily|try again|5\.7\.1)/i;

const MAILBOX_MISSING_REGEX =
    /(5\.1\.1|5\.1\.2|5\.1\.3|5\.1\.10|user unknown|no such user|does not exist|doesn't exist|unknown user|mailbox unavailable|mailbox not found|recipient rejected|invalid recipient|address rejected|account.*disabled|no mailbox)/i;

// ---------------------------------------------------------------------------
// Cache & Port-25 circuit breaker state
// ---------------------------------------------------------------------------
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_SIZE = 2000;
const verificationCache = new Map<string, { result: EmailVerificationResult; expiresAt: number }>();

const PORT25_FAILURE_THRESHOLD = 3;
const PORT25_COOLDOWN_MS = 30 * 60 * 1000;
let consecutivePort25Failures = 0;
let port25BlockedUntil = 0;

function getCached(email: string): EmailVerificationResult | null {
    const entry = verificationCache.get(email);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        verificationCache.delete(email);
        return null;
    }
    return entry.result;
}

function setCached(email: string, result: EmailVerificationResult): void {
    if (verificationCache.size >= CACHE_MAX_SIZE) {
        const firstKey = verificationCache.keys().next().value;
        if (firstKey) verificationCache.delete(firstKey);
    }
    verificationCache.set(email, { result, expiresAt: Date.now() + CACHE_TTL_MS });
}

function isStrictCatchAll(): boolean {
    return process.env.OUTBOUND_STRICT_CATCHALL === 'true';
}

function getExternalProvider(): 'reacher' | 'zerobounce' | 'abstract' | null {
    if ((process.env.REACHER_API_URL || '').trim()) return 'reacher';
    if ((process.env.ZEROBOUNCE_API_KEY || '').trim()) return 'zerobounce';
    if ((process.env.ABSTRACT_EMAIL_API_KEY || '').trim()) return 'abstract';
    return null;
}

export function getVerifierInfo(): VerifierInfo {
    const externalProvider = getExternalProvider();
    const smtpDisabled = process.env.OUTBOUND_DISABLE_SMTP_VERIFY === 'true';
    const port25Blocked = port25BlockedUntil > Date.now();
    const strictCatchAll = isStrictCatchAll();

    let mode = 'DNS/MX + SMTP';
    if (externalProvider) {
        mode = `DNS/MX + ${externalProvider}`;
    } else if (smtpDisabled) {
        mode = 'DNS/MX only';
    } else if (port25Blocked) {
        mode = 'DNS/MX (port 25 blocked)';
    }

    return { mode, externalProvider, port25Blocked, strictCatchAll };
}

// ---------------------------------------------------------------------------
// Layer 1: Strict RFC syntax, disposable domain & sinkhole trap checks
// ---------------------------------------------------------------------------
function validateSyntaxAndHygiene(email: string): {
    valid: boolean;
    local: string;
    domain: string;
    isRole: boolean;
    isDisposable: boolean;
    reason?: string;
} {
    const clean = email.trim().toLowerCase();
    if (!clean || clean.length > 254 || /\s/.test(clean)) {
        return { valid: false, local: '', domain: '', isRole: false, isDisposable: false, reason: 'Invalid email syntax' };
    }
    const parts = clean.split('@');
    if (parts.length !== 2) {
        return { valid: false, local: '', domain: '', isRole: false, isDisposable: false, reason: 'Invalid email syntax (must contain one @)' };
    }
    const [local, domain] = parts;
    if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
        return { valid: false, local, domain, isRole: false, isDisposable: false, reason: 'Invalid email local part syntax' };
    }
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) {
        return { valid: false, local, domain, isRole: false, isDisposable: false, reason: 'Invalid characters in email local part' };
    }
    if (!domain || domain.length > 253 || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
        return { valid: false, local, domain, isRole: false, isDisposable: false, reason: 'Invalid email domain syntax' };
    }
    const labels = domain.split('.');
    if (labels.length < 2) {
        return { valid: false, local, domain, isRole: false, isDisposable: false, reason: 'Email domain missing TLD' };
    }
    for (const label of labels) {
        if (!label || label.length > 63 || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(label)) {
            return { valid: false, local, domain, isRole: false, isDisposable: false, reason: 'Invalid email domain label' };
        }
    }
    const tld = labels[labels.length - 1];
    if (!/^[a-z]{2,24}$/i.test(tld)) {
        return { valid: false, local, domain, isRole: false, isDisposable: false, reason: 'Invalid email TLD' };
    }

    const isRole = ROLE_LOCAL_PARTS.has(local);

    if (SINKHOLE_LOCAL_PARTS.has(local) || SINKHOLE_LOCAL_PART_REGEX.test(local)) {
        return { valid: false, local, domain, isRole, isDisposable: false, reason: `Non-deliverable sinkhole/trap address (${local}@)` };
    }

    const isRegistrarAbuseDomain =
        REGISTRAR_ABUSE_DOMAINS.has(domain) ||
        Array.from(REGISTRAR_ABUSE_DOMAINS).some((d) => domain.endsWith(`.${d}`));
    if (isRegistrarAbuseDomain) {
        return { valid: false, local, domain, isRole, isDisposable: false, reason: `Registrar/abuse domain (${domain})` };
    }

    const isDisposable =
        DISPOSABLE_DOMAINS.has(domain) ||
        Array.from(DISPOSABLE_DOMAINS).some((d) => domain.endsWith(`.${d}`));
    if (isDisposable) {
        return { valid: false, local, domain, isRole, isDisposable: true, reason: `Disposable email domain (${domain})` };
    }

    return { valid: true, local, domain, isRole, isDisposable: false };
}

// ---------------------------------------------------------------------------
// Layer 2: Deep DNS & MX Deliverability Check
// ---------------------------------------------------------------------------
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('DNS timeout')), ms);
        promise.then(
            (val) => {
                clearTimeout(timer);
                resolve(val);
            },
            (err) => {
                clearTimeout(timer);
                reject(err);
            },
        );
    });
}

function isParkedOrLocalMx(exchange: string): boolean {
    const host = exchange.trim().toLowerCase().replace(/\.$/, '');
    return PARKED_MX_PATTERNS.some((re) => re.test(host));
}

async function resolveMxHost(domain: string): Promise<{ ok: boolean; mxHost?: string; reason?: string }> {
    let records: dns.MxRecord[] = [];
    try {
        records = await withTimeout(dns.promises.resolveMx(domain), 3500);
    } catch {
        return { ok: false, reason: 'Domain has no MX record' };
    }

    if (!Array.isArray(records) || records.length === 0) {
        return { ok: false, reason: 'Domain has no MX record' };
    }

    // RFC 7505 Null MX check
    if (records.length === 1 && (!records[0].exchange || records[0].exchange.trim() === '.' || records[0].exchange.trim() === '')) {
        return { ok: false, reason: 'Null MX (RFC 7505 — domain rejects mail)' };
    }

    const sorted = [...records]
        .filter((r) => r.exchange && r.exchange.trim() !== '.' && r.exchange.trim() !== '')
        .sort((a, b) => a.priority - b.priority);

    if (sorted.length === 0) {
        return { ok: false, reason: 'Domain has no usable MX record' };
    }

    const topHosts = sorted.slice(0, 2);
    if (topHosts.every((r) => isParkedOrLocalMx(r.exchange))) {
        return { ok: false, reason: `Parked or invalid MX host (${topHosts[0].exchange})` };
    }

    // Verify at least one of the top 2 MX hosts resolves to an IPv4 or IPv6 address
    for (const rec of topHosts) {
        const host = rec.exchange.trim().toLowerCase().replace(/\.$/, '');
        if (isParkedOrLocalMx(host)) continue;
        try {
            const [v4, v6] = await Promise.allSettled([
                withTimeout(dns.promises.resolve4(host), 3000),
                withTimeout(dns.promises.resolve6(host), 3000),
            ]);
            const hasV4 = v4.status === 'fulfilled' && Array.isArray(v4.value) && v4.value.length > 0;
            const hasV6 = v6.status === 'fulfilled' && Array.isArray(v6.value) && v6.value.length > 0;
            if (hasV4 || hasV6) {
                return { ok: true, mxHost: host };
            }
        } catch {
            /* try next MX */
        }
    }

    return { ok: false, reason: 'MX host does not resolve to an IP address' };
}

// ---------------------------------------------------------------------------
// Layer 3: Optional external API (Reacher / ZeroBounce / AbstractAPI)
// ---------------------------------------------------------------------------
async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = 5000): Promise<Record<string, unknown> | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        if (!res.ok) return null;
        return (await res.json()) as Record<string, unknown>;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function verifyViaExternalApi(
    email: string,
    mxHost: string,
    isRole: boolean,
    isDisposable: boolean,
): Promise<EmailVerificationResult | null> {
    const strictCatchAll = isStrictCatchAll();
    const provider = getExternalProvider();
    if (!provider) return null;

    if (provider === 'reacher') {
        const base = (process.env.REACHER_API_URL || '').trim().replace(/\/+$/, '');
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (process.env.REACHER_API_SECRET?.trim()) {
            headers['x-reacher-secret'] = process.env.REACHER_API_SECRET.trim();
        }
        const data = await fetchJsonWithTimeout(base, {
            method: 'POST',
            headers,
            body: JSON.stringify({ to_email: email }),
        });
        if (!data) return null;

        const reachable = String(data.is_reachable || '').toLowerCase();
        const smtpObj = data.smtp as { is_catch_all?: boolean } | undefined;
        const isCatchAll = Boolean(smtpObj?.is_catch_all);
        if (reachable === 'safe') {
            return { email, status: 'valid', deliverable: true, reason: 'Confirmed deliverable (Reacher)', method: 'reacher', mxHost, isRole, isDisposable, isCatchAll };
        }
        if (reachable === 'invalid') {
            return { email, status: 'invalid', deliverable: false, reason: 'Rejected as invalid (Reacher)', method: 'reacher', mxHost, isRole, isDisposable, isCatchAll };
        }
        if (reachable === 'risky') {
            return isCatchAll
                ? { email, status: 'catch_all', deliverable: !strictCatchAll, reason: 'Catch-all server (Reacher)', method: 'reacher', mxHost, isRole, isDisposable, isCatchAll: true }
                : { email, status: 'risky', deliverable: false, reason: 'Flagged risky (Reacher)', method: 'reacher', mxHost, isRole, isDisposable, isCatchAll: false };
        }
        return { email, status: 'mx_valid', deliverable: true, reason: 'MX verified (Reacher returned unknown)', method: 'reacher', mxHost, isRole, isDisposable, isCatchAll };
    }

    if (provider === 'zerobounce') {
        const key = (process.env.ZEROBOUNCE_API_KEY || '').trim();
        const url = `https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(key)}&email=${encodeURIComponent(email)}`;
        const data = await fetchJsonWithTimeout(url, { method: 'GET' });
        if (!data) return null;

        const st = String(data.status || '').toLowerCase();
        if (st === 'valid') {
            return { email, status: 'valid', deliverable: true, reason: 'Confirmed deliverable (ZeroBounce)', method: 'zerobounce', mxHost, isRole, isDisposable, isCatchAll: false };
        }
        if (st === 'catch-all') {
            return { email, status: 'catch_all', deliverable: !strictCatchAll, reason: 'Catch-all server (ZeroBounce)', method: 'zerobounce', mxHost, isRole, isDisposable, isCatchAll: true };
        }
        if (['invalid', 'spamtrap', 'abuse', 'do_not_mail'].includes(st)) {
            const sub = data.sub_status ? ` (${String(data.sub_status)})` : '';
            return { email, status: 'invalid', deliverable: false, reason: `ZeroBounce: ${st}${sub}`, method: 'zerobounce', mxHost, isRole, isDisposable, isCatchAll: false };
        }
        return { email, status: 'mx_valid', deliverable: true, reason: 'MX verified (ZeroBounce unknown)', method: 'zerobounce', mxHost, isRole, isDisposable, isCatchAll: false };
    }

    if (provider === 'abstract') {
        const key = (process.env.ABSTRACT_EMAIL_API_KEY || '').trim();
        const url = `https://emailvalidation.abstractapi.com/v1/?api_key=${encodeURIComponent(key)}&email=${encodeURIComponent(email)}`;
        const data = await fetchJsonWithTimeout(url, { method: 'GET' });
        if (!data) return null;

        const deliverability = String(data.deliverability || '').toUpperCase();
        const catchAllVal = (data.is_catchall_email as { value?: boolean } | undefined)?.value;
        const isCatchAll = Boolean(catchAllVal);

        if (deliverability === 'DELIVERABLE') {
            return { email, status: 'valid', deliverable: true, reason: 'Confirmed deliverable (AbstractAPI)', method: 'abstract', mxHost, isRole, isDisposable, isCatchAll };
        }
        if (deliverability === 'UNDELIVERABLE') {
            return { email, status: 'invalid', deliverable: false, reason: 'Undeliverable (AbstractAPI)', method: 'abstract', mxHost, isRole, isDisposable, isCatchAll };
        }
        if (deliverability === 'RISKY') {
            return isCatchAll
                ? { email, status: 'catch_all', deliverable: !strictCatchAll, reason: 'Catch-all server (AbstractAPI)', method: 'abstract', mxHost, isRole, isDisposable, isCatchAll: true }
                : { email, status: 'risky', deliverable: false, reason: 'Flagged risky (AbstractAPI)', method: 'abstract', mxHost, isRole, isDisposable, isCatchAll: false };
        }
        return { email, status: 'mx_valid', deliverable: true, reason: 'MX verified (AbstractAPI unknown)', method: 'abstract', mxHost, isRole, isDisposable, isCatchAll };
    }

    return null;
}

// ---------------------------------------------------------------------------
// Layer 4: Native SMTP RCPT TO handshake + catch-all probe & port-25 breaker
// ---------------------------------------------------------------------------
interface SmtpReply {
    code: number;
    text: string;
}

function probeSmtpMailbox(
    email: string,
    domain: string,
    mxHost: string,
    isRole: boolean,
    isDisposable: boolean,
): Promise<EmailVerificationResult> {
    const strictCatchAll = isStrictCatchAll();
    const heloHost = (process.env.OUTBOUND_VERIFY_HELO_HOST || 'outbound.domainliq.com').trim();
    const mailFrom = (process.env.OUTBOUND_VERIFY_FROM || 'verify@domainliq.com').trim();

    return new Promise((resolve) => {
        let settled = false;
        let connected = false;
        let buffer = '';
        let step: 'banner' | 'ehlo' | 'mail' | 'rcpt' | 'catchall' | 'done' = 'banner';
        const socket = new net.Socket();

        const overallTimer = setTimeout(() => {
            if (!connected) {
                recordPort25Failure();
            }
            finish({
                email,
                status: 'mx_valid',
                deliverable: true,
                reason: connected ? 'MX verified (SMTP probe timed out)' : 'MX verified (port 25 connect timeout)',
                method: connected ? 'smtp' : 'dns',
                mxHost,
                isRole,
                isDisposable,
                isCatchAll: false,
            });
        }, 8000);

        const connectTimer = setTimeout(() => {
            if (!connected) {
                recordPort25Failure();
                finish({
                    email,
                    status: 'mx_valid',
                    deliverable: true,
                    reason: 'MX verified (port 25 connect timeout)',
                    method: 'dns',
                    mxHost,
                    isRole,
                    isDisposable,
                    isCatchAll: false,
                });
            }
        }, 4000);

        const finish = (result: EmailVerificationResult) => {
            if (settled) return;
            settled = true;
            clearTimeout(overallTimer);
            clearTimeout(connectTimer);
            try {
                if (!socket.destroyed) {
                    socket.write('QUIT\r\n');
                    socket.end();
                }
            } catch {
                /* ignore */
            }
            socket.destroy();
            resolve(result);
        };

        const parseCompletedReply = (): SmtpReply | null => {
            const lines = buffer.split(/\r?\n/);
            // Last element is incomplete trailing text
            for (let i = 0; i < lines.length - 1; i++) {
                const line = lines[i];
                // Multi-line replies use "250-...", final line uses "250 ..." or just "250"
                const m = line.match(/^(\d{3})([ -])(.*)$/);
                if (m && m[2] === ' ') {
                    const consumed = lines.slice(0, i + 1).join('\n');
                    buffer = lines.slice(i + 1).join('\n');
                    return { code: Number(m[1]), text: consumed };
                }
                const shortMatch = line.match(/^(\d{3})$/);
                if (shortMatch) {
                    const consumed = lines.slice(0, i + 1).join('\n');
                    buffer = lines.slice(i + 1).join('\n');
                    return { code: Number(shortMatch[1]), text: consumed };
                }
            }
            return null;
        };

        const handleReply = (reply: SmtpReply) => {
            if (step === 'banner') {
                if (reply.code === 220) {
                    step = 'ehlo';
                    socket.write(`EHLO ${heloHost}\r\n`);
                } else {
                    finish({
                        email, status: 'mx_valid', deliverable: true,
                        reason: `MX verified (SMTP banner ${reply.code})`,
                        method: 'smtp', mxHost, isRole, isDisposable, isCatchAll: false,
                    });
                }
                return;
            }

            if (step === 'ehlo') {
                if (reply.code >= 200 && reply.code < 300) {
                    step = 'mail';
                    socket.write(`MAIL FROM:<${mailFrom}>\r\n`);
                } else {
                    finish({
                        email, status: 'mx_valid', deliverable: true,
                        reason: `MX verified (EHLO returned ${reply.code})`,
                        method: 'smtp', mxHost, isRole, isDisposable, isCatchAll: false,
                    });
                }
                return;
            }

            if (step === 'mail') {
                if (reply.code >= 200 && reply.code < 300) {
                    step = 'rcpt';
                    socket.write(`RCPT TO:<${email}>\r\n`);
                } else {
                    finish({
                        email, status: 'mx_valid', deliverable: true,
                        reason: 'MX verified (SMTP sender policy deferred probe)',
                        method: 'smtp', mxHost, isRole, isDisposable, isCatchAll: false,
                    });
                }
                return;
            }

            if (step === 'rcpt') {
                if (reply.code === 250 || reply.code === 251) {
                    step = 'catchall';
                    socket.write(`RCPT TO:<dlq-no-such-user-9f8a7b6c@${domain}>\r\n`);
                    return;
                }

                if ([550, 551, 552, 553, 554].includes(reply.code)) {
                    // Critical false-negative guard: never reject an email when the MX blocked our IP/policy
                    if (IP_OR_POLICY_BLOCK_REGEX.test(reply.text)) {
                        finish({
                            email, status: 'mx_valid', deliverable: true,
                            reason: 'MX verified (SMTP probe blocked by receiver IP policy)',
                            method: 'smtp', mxHost, isRole, isDisposable, isCatchAll: false,
                        });
                        return;
                    }
                    if (MAILBOX_MISSING_REGEX.test(reply.text) || [550, 551, 553].includes(reply.code)) {
                        finish({
                            email, status: 'invalid', deliverable: false,
                            reason: 'Mailbox rejected by MX (5xx user unknown)',
                            method: 'smtp', mxHost, isRole, isDisposable, isCatchAll: false,
                        });
                        return;
                    }
                }

                // 4xx or unrecognized code -> treat as MX verified (deferred/greylisted)
                finish({
                    email, status: 'mx_valid', deliverable: true,
                    reason: `MX verified (SMTP deferred/greylisted: ${reply.code})`,
                    method: 'smtp', mxHost, isRole, isDisposable, isCatchAll: false,
                });
                return;
            }

            if (step === 'catchall') {
                step = 'done';
                if (reply.code === 250 || reply.code === 251) {
                    finish({
                        email,
                        status: 'catch_all',
                        deliverable: !strictCatchAll,
                        reason: 'Catch-all mail server (MX verified)',
                        method: 'smtp',
                        mxHost,
                        isRole,
                        isDisposable,
                        isCatchAll: true,
                    });
                } else {
                    finish({
                        email,
                        status: 'valid',
                        deliverable: true,
                        reason: 'SMTP mailbox confirmed',
                        method: 'smtp',
                        mxHost,
                        isRole,
                        isDisposable,
                        isCatchAll: false,
                    });
                }
            }
        };

        socket.on('connect', () => {
            connected = true;
            clearTimeout(connectTimer);
            consecutivePort25Failures = 0;
        });

        socket.on('data', (chunk) => {
            if (settled) return;
            buffer += chunk.toString('utf8');
            let reply = parseCompletedReply();
            while (reply && !settled) {
                handleReply(reply);
                reply = parseCompletedReply();
            }
        });

        socket.on('error', (err: NodeJS.ErrnoException) => {
            if (!connected && ['ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH'].includes(err.code || '')) {
                recordPort25Failure();
            }
            finish({
                email,
                status: 'mx_valid',
                deliverable: true,
                reason: connected ? 'MX verified (SMTP connection reset)' : `MX verified (port 25 unreachable: ${err.code || 'error'})`,
                method: connected ? 'smtp' : 'dns',
                mxHost,
                isRole,
                isDisposable,
                isCatchAll: false,
            });
        });

        socket.on('end', () => {
            finish({
                email,
                status: 'mx_valid',
                deliverable: true,
                reason: 'MX verified (SMTP closed connection early)',
                method: 'dns',
                mxHost,
                isRole,
                isDisposable,
                isCatchAll: false,
            });
        });

        socket.connect(25, mxHost);
    });
}

function recordPort25Failure(): void {
    consecutivePort25Failures++;
    if (consecutivePort25Failures >= PORT25_FAILURE_THRESHOLD) {
        port25BlockedUntil = Date.now() + PORT25_COOLDOWN_MS;
        console.warn('[Outbound Verifier] Port 25 appears blocked — falling back to DNS/MX mode for 30 min.');
    }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export async function verifyEmailAddress(
    rawEmail: string,
    opts: { forceFresh?: boolean } = {},
): Promise<EmailVerificationResult> {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!opts.forceFresh) {
        const cached = getCached(email);
        if (cached) return cached;
    }

    // Layer 1: Syntax, disposable & trap hygiene
    const syntax = validateSyntaxAndHygiene(email);
    if (!syntax.valid) {
        const res: EmailVerificationResult = {
            email,
            status: 'invalid',
            deliverable: false,
            reason: syntax.reason || 'Invalid email',
            method: 'syntax',
            isRole: syntax.isRole,
            isDisposable: syntax.isDisposable,
            isCatchAll: false,
        };
        setCached(email, res);
        return res;
    }

    // Layer 2: Deep DNS / MX deliverability check
    const mx = await resolveMxHost(syntax.domain);
    if (!mx.ok || !mx.mxHost) {
        const res: EmailVerificationResult = {
            email,
            status: 'invalid',
            deliverable: false,
            reason: mx.reason || 'Domain has no valid MX record',
            method: 'dns',
            isRole: syntax.isRole,
            isDisposable: false,
            isCatchAll: false,
        };
        setCached(email, res);
        return res;
    }

    // Layer 3: Optional external API (Reacher / ZeroBounce / AbstractAPI)
    const ext = await verifyViaExternalApi(email, mx.mxHost, syntax.isRole, false);
    if (ext) {
        setCached(email, ext);
        return ext;
    }

    // Layer 4: Native SMTP RCPT TO + catch-all probe (with port-25 circuit breaker)
    const smtpDisabled = process.env.OUTBOUND_DISABLE_SMTP_VERIFY === 'true';
    if (smtpDisabled || port25BlockedUntil > Date.now()) {
        const res: EmailVerificationResult = {
            email,
            status: 'mx_valid',
            deliverable: true,
            reason: smtpDisabled ? 'MX verified (SMTP probe disabled)' : 'MX verified (port 25 blocked — DNS/MX mode)',
            method: 'dns',
            mxHost: mx.mxHost,
            isRole: syntax.isRole,
            isDisposable: false,
            isCatchAll: false,
        };
        setCached(email, res);
        return res;
    }

    const smtpRes = await probeSmtpMailbox(email, syntax.domain, mx.mxHost, syntax.isRole, false);
    setCached(email, smtpRes);
    return smtpRes;
}

export async function verifyCandidateList(
    candidates: string[],
    targetDomain: string,
    maxTries = 3,
): Promise<{
    selected: { email: string; verification: EmailVerificationResult } | null;
    attempts: EmailVerificationResult[];
}> {
    const ranked = rankContactEmails(candidates, targetDomain);
    const ordered = ranked.length > 0 ? ranked : Array.from(new Set(candidates.map((c) => c.trim().toLowerCase()).filter(Boolean)));
    const toTest = ordered.slice(0, maxTries);

    const attempts: EmailVerificationResult[] = [];
    for (const candidate of toTest) {
        const verification = await verifyEmailAddress(candidate);
        attempts.push(verification);
        if (verification.deliverable) {
            return { selected: { email: candidate, verification }, attempts };
        }
    }

    return { selected: null, attempts };
}

export async function pickFirstVerifiedEmail(
    candidates: string[],
    targetDomain: string,
): Promise<{ email: string; verification: EmailVerificationResult } | null> {
    const { selected } = await verifyCandidateList(candidates, targetDomain, 3);
    return selected;
}
