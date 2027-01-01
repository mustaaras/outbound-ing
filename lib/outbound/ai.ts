import { generateLlmText } from "@/lib/outbound/llm";
import {
  getOutreachStyleMeta,
  normalizeOutreachStyle,
  sanitizeCustomInstructions,
  type OutreachStyle,
} from "@/lib/outbound/strategies";
import {
  buildFollowUpSubject,
  pickPoolSubject,
  sanitizeSubject,
} from "@/lib/outbound/subjects";

export interface PitchContext {
  sellDomain: string;
  targetDomain: string;
  targetEmail: string;
  senderName?: string | null;
  askingPrice?: number | null;
  companyName?: string | null;
  companySummary?: string | null;
  source?: string | null;
  angle?: string | null;
  sourceNote?: string | null;
  domainIndustry?: string | null;
  upgradeAngles?: string[] | null;
  isFollowUp?: boolean;
  outreachStyle?: OutreachStyle | string | null;
  customInstructions?: string | null;
  useAi?: boolean;
  campaignId?: string | null;
  subjectSlotIndex?: number;
  usedSubjects?: Iterable<string>;
  forcedSubject?: string | null;
  originalSubject?: string | null;
}

export interface PitchResult {
  subject: string;
  body: string;
  skipped?: boolean;
  skipReason?: string;
  aiGenerated?: boolean;
}

function resolveSignOff(senderName?: string | null): string {
  const clean = (senderName || "").trim();
  return clean || "Domain Owner";
}

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(h, 31) + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function formatPricePhrase(askingPrice?: number | null): string {
  if (askingPrice && askingPrice > 0) {
    return `I have it listed at $${askingPrice.toLocaleString("en-US")}.`;
  }
  return "I am open to reasonable offers.";
}

function buildFallbackPitch(ctx: PitchContext): { subject: string; body: string } {
  const signOff = resolveSignOff(ctx.senderName);
  const style = normalizeOutreachStyle(ctx.outreachStyle);
  const obSell = ctx.sellDomain.replaceAll(".", "&#46;");
  const obTarget = ctx.targetDomain.replaceAll(".", "&#46;");
  const h = hashSeed(`${ctx.targetEmail}:${ctx.sellDomain}`);
  const greeting = ctx.companyName ? `Hi ${ctx.companyName} team,` : "Hi there,";
  const priceLine = formatPricePhrase(ctx.askingPrice);

  const subject = ctx.isFollowUp
    ? buildFollowUpSubject(ctx.originalSubject, ctx.sellDomain, ctx.targetDomain)
    : ctx.forcedSubject?.trim()
      ? sanitizeSubject(ctx.forcedSubject, ctx.sellDomain, ctx.targetDomain)
      : pickPoolSubject({
          sellDomain: ctx.sellDomain,
          targetDomain: ctx.targetDomain,
          companyName: ctx.companyName,
          outreachStyle: ctx.outreachStyle,
          askingPrice: ctx.askingPrice,
          campaignId: ctx.campaignId,
          slotIndex: ctx.subjectSlotIndex,
          usedSubjects: ctx.usedSubjects,
        });

  if (ctx.isFollowUp) {
    if (style === "ultra_short") {
      return {
        subject,
        body: `${greeting}\n\nQuick bump — ${obSell} is still available. ${priceLine} Just reply if interested.\n\n${signOff}`,
      };
    }
    if (style === "soft_inquiry") {
      return {
        subject,
        body: `${greeting}\n\nWanted to briefly check in before listing ${obSell} more broadly — would acquiring it be of any interest to your team?\n\nBest,\n${signOff}`,
      };
    }
    const followBodies = [
      `${greeting}\n\nJust floating this back to the top of your inbox in case it was missed — I still have ${obSell} available. ${priceLine}\n\nYou can visit ${obSell} directly in your browser to purchase it right away, or simply reply here with any questions.\n\nBest,\n${signOff}`,
      `${greeting}\n\nQuick follow-up on ${obSell}. Since you operate ${obTarget}, I wanted to make sure you had a chance to see it before it moves. ${priceLine}\n\nFeel free to visit ${obSell} directly to buy it now, or just reply here — no pressure.\n\nBest regards,\n${signOff}`,
    ];
    return {
      subject,
      body: followBodies[h % followBodies.length],
    };
  }

  if (style === "ultra_short") {
    return {
      subject,
      body: `${greeting}\n\nI own ${obSell} and it's currently available. ${priceLine} Let me know if it's relevant to ${obTarget} — happy to chat.\n\n${signOff}`,
    };
  }

  if (style === "soft_inquiry") {
    return {
      subject,
      body: `${greeting}\n\nI'm the current owner of ${obSell}. Since you operate ${obTarget}, I wanted to ask — would acquiring ${obSell} ever make sense for your brand or a future project?\n\nNo pressure either way, just checking with you directly before exploring other options.\n\nBest,\n${signOff}`,
    };
  }

  if (style === "quick_sale") {
    return {
      subject,
      body: `${greeting}\n\nI'm trimming down my personal domain portfolio and offering ${obSell} directly to end users. ${priceLine}\n\nGiven your presence at ${obTarget}, I thought I'd share it with you directly for a straightforward, fast transfer. You can open ${obSell} in your browser to grab it now, or reply here if you'd like to discuss.\n\nBest,\n${signOff}`,
    };
  }

  if (style === "brand_upgrade") {
    return {
      subject,
      body: `${greeting}\n\nI own ${obSell} and wanted to reach out because you operate on ${obTarget}. Securing ${obSell} can help cut down type-in traffic leakage, prevent email misroutes, and present a cleaner brand as you grow.\n\n${priceLine} You can visit ${obSell} directly in your browser to see the listing, or reply here if you'd like to talk through a transfer.\n\nBest regards,\n${signOff}`,
    };
  }

  const angle = ctx.angle || "brand_protection";
  const angleNote: Record<string, string> = {
    tld_upgrade: `Since you operate on ${obTarget}, upgrading to ${obSell} could help eliminate traffic leakage and strengthen direct brand trust.`,
    workaround_upgrade: `Because you currently use ${obTarget}, moving to the cleaner ${obSell} name could make your brand easier to type, remember, and share.`,
    product_match: `Given what you're building at ${obTarget}, ${obSell} looked like a natural brand fit.`,
    keyword_match: `Since ${obTarget} operates in a closely related space, I thought ${obSell} could be relevant for a product line or brand expansion.`,
    brand_protection: `Because you own ${obTarget}, I thought you'd want to know it's available for brand protection or expansion.`,
  };
  const reason = angleNote[angle] || angleNote.brand_protection;

  const bodies = [
    `${greeting}\n\nI'm the current owner of ${obSell} and I've decided to put it up for sale. ${reason}\n\n${priceLine} You can visit ${obSell} directly in your browser to see the listing and buy it now, or just reply to this email if you have any questions — no pressure.\n\nBest regards,\n${signOff}`,
    `${greeting}\n\nJust a brief note — I own ${obSell} and it's currently available for purchase. ${reason}\n\n${priceLine} If you're interested, you can visit ${obSell} directly to complete the purchase right away, or simply reply here.\n\nBest,\n${signOff}`,
    `${greeting}\n\nSending a quick, no-pressure note that I'm selling ${obSell}. ${reason}\n\n${priceLine} Feel free to open ${obSell} directly in your browser to grab it, or reply anytime if you'd like to discuss.\n\nKind regards,\n${signOff}`,
  ];

  return {
    subject,
    body: bodies[h % bodies.length],
  };
}

function sanitizeOutput(
  subject: string,
  body: string,
  sellDomain: string,
  targetDomain: string
): { subject: string; body: string } {
  const obSell = sellDomain.replaceAll(".", "&#46;");
  const obTarget = targetDomain.replaceAll(".", "&#46;");

  let cleanBody = body
    .replace(/\bescrow\b/gi, "buyer protection")
    .replace(/\boutbound\.ing\b/gi, "")
    .replace(/\bdomainliq(?:\.com)?\b/gi, "")
    .replace(/\bhttpslabs(?:\s+llc)?(?:\.com)?\b/gi, "")
    .replace(/https?:\/\/[^\s)]+/gi, "")
    .split(sellDomain)
    .join(obSell)
    .split(targetDomain)
    .join(obTarget)
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const cleanSubject = sanitizeSubject(subject, sellDomain, targetDomain);

  if (!cleanBody) cleanBody = body;

  return { subject: cleanSubject, body: cleanBody };
}

export async function generatePersonalizedPitch(
  ctx: PitchContext
): Promise<PitchResult> {
  const fallback = { ...buildFallbackPitch(ctx), aiGenerated: false };
  // Reserve LLM quota for AI-enabled plans on initial 1-to-1 outreach pitches;
  // use smart templates for follow-ups and Free-tier campaigns.
  if (ctx.isFollowUp || ctx.useAi === false) {
    return fallback;
  }
  const signOff = resolveSignOff(ctx.senderName);

  const obSell = ctx.sellDomain.replaceAll(".", "&#46;");
  const obTarget = ctx.targetDomain.replaceAll(".", "&#46;");
  const chosenSubject = fallback.subject;
  const allowRelevanceSkip =
    !ctx.isFollowUp &&
    (ctx.angle === "product_match" || ctx.angle === "keyword_match");
  const industryLine = ctx.domainIndustry
    ? `\nDomain industry: ${ctx.domainIndustry}`
    : "";
  const angleHint =
    Array.isArray(ctx.upgradeAngles) && ctx.upgradeAngles.length > 0
      ? `\nKey value angle: ${ctx.upgradeAngles[0]}`
      : "";
  const skipRule = allowRelevanceSkip
    ? `\n- If the prospect is clearly NOT a potential buyer (e.g., an open-source app directory like F-Droid, a government/university portal, a news publisher, or completely unrelated), respond with a single line: SKIP: <brief reason>`
    : "";

  const styleMeta = getOutreachStyleMeta(ctx.outreachStyle);
  const customNote = sanitizeCustomInstructions(ctx.customInstructions);
  const customNoteBlock = customNote
    ? `\nUser-specific preference (follow unless it conflicts with safety rules below): ${customNote}`
    : "";
  const isSoftInquiry = styleMeta.id === "soft_inquiry";

  const prompt = `Write a short, genuine, human-sounding cold outreach email (${styleMeta.wordTarget}) written directly by the individual owner of the domain, ${signOff}.
${styleMeta.promptGuidance}${customNoteBlock}
Email subject (already chosen — do NOT output a Subject line): "${chosenSubject}"
Domain for sale: "${obSell}"${isSoftInquiry ? "" : ctx.askingPrice ? ` (listed at $${ctx.askingPrice.toLocaleString("en-US")})` : " (open to offers)"}
Prospect domain: "${obTarget}"
Recipient email: ${ctx.targetEmail}
Company / project name: ${ctx.companyName || "unknown"}
What they build: ${ctx.companySummary || "not available"}
Discovery angle: ${ctx.angle || "brand_protection"}
Context note: ${ctx.sourceNote || "matched domain owner"}${industryLine}${angleHint}

Rules:${skipRule}
- Write in first-person singular ("I own ...", "I'm selling ...").
- Do NOT mention any marketplace, platform, agency, or company name.
- Reference what they build naturally in 1 brief clause ONLY if company/summary info is provided (never invent details).
- Clearly state why "${obSell}" is relevant (upgrade, cleaner brand, brand protection, or product match).
- Calm, factual, respectful tone — NO hype, NO fake urgency, NO word "escrow".
- ${isSoftInquiry ? "End with a low-friction question without pushing a hard price or checkout link." : `Tell them they can visit "${obSell}" directly in their browser to buy it now, or reply directly with questions.`}
- NO raw URLs (no http/https), NO HTML tags, NO markdown.
- Always render both domains with &#46; in the body ("${obSell}", "${obTarget}") so email clients don't auto-link them.
- Sign off simply as "${signOff}".
- Do NOT include a "Subject:" line. Start directly with the email greeting and body (no preamble).`;

  const content = await generateLlmText(prompt, {
    system:
      "You write concise, respectful plain-text outreach emails from an individual domain owner. Never mention any marketplace or company name and never use the word escrow.",
    timeoutMs: 22000,
    maxTokens: 320,
    temperature: 0.6,
  });

  if (!content) return fallback;

  if (allowRelevanceSkip) {
    const skipMatch = content.trim().match(/^SKIP:\s*(.+)/i);
    if (skipMatch?.[1]) {
      return {
        subject: "",
        body: "",
        skipped: true,
        skipReason: skipMatch[1].trim().slice(0, 180),
        aiGenerated: true,
      };
    }
  }

  let body = content.trim();
  const lines = body.split("\n");
  const firstNonEmptyIdx = lines.findIndex((l) => l.trim().length > 0);
  if (
    firstNonEmptyIdx !== -1 &&
    /^subject:/i.test(lines[firstNonEmptyIdx].trim())
  ) {
    body = lines.slice(firstNonEmptyIdx + 1).join("\n").trim();
  }

  if (!body || body.length < 30) {
    return fallback;
  }

  return {
    ...sanitizeOutput(chosenSubject, body, ctx.sellDomain, ctx.targetDomain),
    aiGenerated: true,
  };
}
