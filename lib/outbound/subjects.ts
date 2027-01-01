import {
  normalizeOutreachStyle,
  type OutreachStyle,
} from "@/lib/outbound/strategies";

export interface SubjectContext {
  sellDomain: string;
  targetDomain: string;
  companyName?: string | null;
  outreachStyle?: OutreachStyle | string | null;
  askingPrice?: number | null;
  campaignId?: string | null;
  slotIndex?: number;
  usedSubjects?: Iterable<string>;
}

interface TemplateInput {
  subSell: string;
  subTarget: string;
  brandOrTarget: string;
  hasAskingPrice: boolean;
}

type SubjectTemplateFn = (input: TemplateInput) => string;

const MAX_SUBJECT_LENGTH = 65;

const GENERIC_COMPANY_NAMES = new Set([
  "home",
  "welcome",
  "unknown",
  "index",
  "contact",
  "about",
  "official site",
]);

function fnv1aHash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithSeed<T>(items: readonly T[], seed: string): T[] {
  const arr = [...items];
  const rand = mulberry32(fnv1aHash(seed));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function normalizeSubjectKey(subject: string): string {
  return subject.trim().replace(/\s+/g, " ").toLowerCase();
}

export function sanitizeSubject(
  subject: string,
  sellDomain: string,
  targetDomain: string
): string {
  const subSell = sellDomain.replaceAll(".", " .");
  const subTarget = targetDomain.replaceAll(".", " .");

  let clean = subject
    .replace(/\bescrow\b/gi, "buyer protection")
    .replace(/\boutbound\.ing\b/gi, "")
    .replace(/\bdomainliq(?:\.com)?\b/gi, "")
    .replace(/\bhttpslabs(?:\s+llc)?(?:\.com)?\b/gi, "")
    .replace(/^subject:\s*/i, "")
    .replace(/^["']|["']$/g, "");

  if (sellDomain) {
    clean = clean.split(sellDomain).join(subSell);
  }
  if (targetDomain) {
    clean = clean.split(targetDomain).join(subTarget);
  }

  clean = clean
    .split("&#46;")
    .join(" .")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (!clean) {
    return `Quick note regarding ${subSell}`;
  }
  return clean;
}

function cleanShortCompanyName(
  companyName: string | null | undefined,
  targetDomain: string
): string | null {
  if (!companyName) return null;
  const firstSegment = companyName
    .split(/\s+(?:\||—|–|-|·)\s+/)[0]
    ?.trim();
  if (!firstSegment) return null;
  if (firstSegment.length > 24) return null;
  if (/[@/]|https?:/i.test(firstSegment)) return null;
  const lower = firstSegment.toLowerCase();
  if (lower === targetDomain.trim().toLowerCase()) return null;
  if (GENERIC_COMPANY_NAMES.has(lower)) return null;
  return firstSegment;
}

function pickCompact(candidate: string, fallback: string): string {
  return candidate.length <= MAX_SUBJECT_LENGTH ? candidate : fallback;
}

const NEUTRAL_OWNER_TEMPLATES: readonly SubjectTemplateFn[] = [
  ({ subSell }) => `Quick note regarding ${subSell}`,
  ({ subSell }) => `Quick question about ${subSell}`,
  ({ subSell }) => `${subSell}`,
  ({ subSell }) => `About ${subSell}`,
  ({ subSell }) => `${subSell} — available if relevant`,
  ({ subSell }) => `Regarding ${subSell}`,
  ({ subSell }) => `${subSell} — relevant to your brand?`,
  ({ subSell }) => `Question about ${subSell}`,
  ({ subSell }) => `Brief note on ${subSell}`,
  ({ subSell }) => `${subSell} availability`,
  ({ subSell, brandOrTarget }) =>
    pickCompact(`${subSell} for ${brandOrTarget}?`, `${subSell} for your team?`),
  ({ subSell }) => `Checking in on ${subSell}`,
  ({ subSell, brandOrTarget }) =>
    pickCompact(
      `Thought of ${brandOrTarget} — ${subSell}`,
      `Thought of your team — ${subSell}`
    ),
  ({ subSell }) => `Owner of ${subSell}`,
  ({ subSell }) => `${subSell} — quick inquiry`,
  ({ subSell }) => `Note about ${subSell}`,
];

const STYLE_ADDITIONS: Record<
  Exclude<OutreachStyle, "ultra_short">,
  readonly SubjectTemplateFn[]
> = {
  direct_owner: [
    ({ subSell }) => `Direct inquiry: ${subSell}`,
    ({ subSell }) => `${subSell} is available`,
    ({ subSell }) => `Passing along ${subSell}`,
    ({ subSell }) => `Sharing ${subSell} directly`,
    ({ subSell, hasAskingPrice }) =>
      hasAskingPrice
        ? `${subSell} — direct owner note`
        : `${subSell} — open to offers`,
    ({ subSell }) => `Interested in ${subSell}?`,
  ],
  soft_inquiry: [
    ({ subSell }) => `Would ${subSell} be useful?`,
    ({ subSell }) => `Is ${subSell} on your radar?`,
    ({ subSell }) => `Ever considered ${subSell}?`,
    ({ subSell }) => `Quick thought on ${subSell}`,
    ({ subSell }) => `Checking interest in ${subSell}`,
  ],
  brand_upgrade: [
    ({ subSell, subTarget }) =>
      pickCompact(
        `${subSell} — brand upgrade for ${subTarget}?`,
        `${subSell} — brand upgrade?`
      ),
    ({ subSell, brandOrTarget }) =>
      pickCompact(`${subSell} for ${brandOrTarget}`, `${subSell} — brand fit`),
    ({ subSell }) => `Brand match: ${subSell}`,
    ({ subSell }) => `Domain upgrade — ${subSell}`,
    ({ subSell, brandOrTarget }) =>
      pickCompact(
        `${subSell} + ${brandOrTarget}`,
        `Clean brand fit: ${subSell}`
      ),
    ({ subSell }) => `Shorter domain: ${subSell}`,
  ],
  quick_sale: [
    ({ subSell }) => `${subSell} — priced to move`,
    ({ subSell }) => `${subSell} — portfolio pruning`,
    ({ subSell }) => `Trimming my portfolio: ${subSell}`,
    ({ subSell }) => `${subSell} — straightforward transfer`,
    ({ subSell }) => `${subSell} — direct sale`,
    ({ subSell }) => `Letting go of ${subSell}`,
  ],
};

const ULTRA_SHORT_TEMPLATES: readonly SubjectTemplateFn[] = [
  ({ subSell }) => `${subSell}`,
  ({ subSell }) => `${subSell}?`,
  ({ subSell }) => `About ${subSell}`,
  ({ subSell }) => `On ${subSell}`,
  ({ subSell }) => `Note: ${subSell}`,
  ({ subSell }) => `${subSell} note`,
  ({ subSell }) => `${subSell} domain`,
  ({ subSell }) => `${subSell} — quick note`,
  ({ subSell }) => `${subSell} — quick ask`,
  ({ subSell }) => `${subSell} — available`,
  ({ subSell }) => `Regarding ${subSell}`,
  ({ subSell }) => `Question: ${subSell}`,
  ({ subSell }) => `${subSell} inquiry`,
  ({ subSell }) => `Owner of ${subSell}`,
  ({ subSell, brandOrTarget }) =>
    pickCompact(`${subSell} for ${brandOrTarget}?`, `${subSell} for you?`),
  ({ subSell }) => `Quick note: ${subSell}`,
  ({ subSell }) => `${subSell} availability`,
  ({ subSell }) => `Brief note: ${subSell}`,
  ({ subSell }) => `Checking on ${subSell}`,
  ({ subSell }) => `Interested in ${subSell}?`,
  ({ subSell }) => `${subSell} — relevant?`,
  ({ subSell }) => `Thought of you: ${subSell}`,
];

export function getSubjectPoolForStyle(
  outreachStyle?: OutreachStyle | string | null
): SubjectTemplateFn[] {
  const style = normalizeOutreachStyle(outreachStyle);
  if (style === "ultra_short") {
    return [...ULTRA_SHORT_TEMPLATES];
  }
  return [...NEUTRAL_OWNER_TEMPLATES, ...STYLE_ADDITIONS[style]];
}

export function pickPoolSubject(ctx: SubjectContext): string {
  const sellDomain = ctx.sellDomain;
  const targetDomain = ctx.targetDomain;
  const subSell = sellDomain.replaceAll(".", " .");
  const subTarget = targetDomain.replaceAll(".", " .");
  const shortCompany = cleanShortCompanyName(ctx.companyName, targetDomain);
  const brandOrTarget = shortCompany || subTarget;
  const hasAskingPrice = Boolean(ctx.askingPrice && ctx.askingPrice > 0);

  const templateInput: TemplateInput = {
    subSell,
    subTarget,
    brandOrTarget,
    hasAskingPrice,
  };

  const pool = getSubjectPoolForStyle(ctx.outreachStyle);
  const shuffleSeed = `${ctx.campaignId || "default"}:${sellDomain.toLowerCase()}`;
  const shuffled = shuffleWithSeed(pool, shuffleSeed);

  const usedSet = new Set<string>();
  if (ctx.usedSubjects) {
    for (const s of ctx.usedSubjects) {
      const key = normalizeSubjectKey(s);
      if (key) usedSet.add(key);
    }
  }

  const startIdx =
    typeof ctx.slotIndex === "number" &&
    Number.isFinite(ctx.slotIndex) &&
    ctx.slotIndex >= 0
      ? Math.floor(ctx.slotIndex) % shuffled.length
      : fnv1aHash(`${targetDomain.toLowerCase()}:${sellDomain.toLowerCase()}`) %
        shuffled.length;

  for (let offset = 0; offset < shuffled.length; offset++) {
    const idx = (startIdx + offset) % shuffled.length;
    const raw = shuffled[idx](templateInput);
    const cleaned = sanitizeSubject(raw, sellDomain, targetDomain);
    const key = normalizeSubjectKey(cleaned);
    if (!usedSet.has(key)) {
      return cleaned;
    }
  }

  return sanitizeSubject(shuffled[startIdx](templateInput), sellDomain, targetDomain);
}

export function buildFollowUpSubject(
  originalSubject: string | null | undefined,
  sellDomain: string,
  targetDomain: string
): string {
  const stripped = (originalSubject || "")
    .trim()
    .replace(/^(?:(?:re|fwd?):\s*)+/i, "")
    .trim();

  if (stripped) {
    const clean = sanitizeSubject(stripped, sellDomain, targetDomain);
    if (clean) return `Re: ${clean}`;
  }

  return `Re: ${sellDomain.replaceAll(".", " .")}`;
}
