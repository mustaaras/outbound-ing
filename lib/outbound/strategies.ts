export type PortfolioPriority =
  | "soonest_expiring"
  | "highest_price"
  | "lowest_price"
  | "alphabetical";

export interface PortfolioPriorityMeta {
  id: PortfolioPriority;
  label: string;
  shortLabel: string;
  description: string;
}

export const PORTFOLIO_PRIORITIES: PortfolioPriorityMeta[] = [
  {
    id: "soonest_expiring",
    label: "Soonest Expiring First",
    shortLabel: "Soonest expiring",
    description:
      "Prioritizes domains closest to renewal so you sell before paying renewal fees.",
  },
  {
    id: "highest_price",
    label: "Highest Price First",
    shortLabel: "Highest price",
    description:
      "Prioritizes your highest-priced BIN domains so plan slots go to top value names.",
  },
  {
    id: "lowest_price",
    label: "Lowest Price First",
    shortLabel: "Lowest price",
    description:
      "Prioritizes lower-priced domains for fast liquidation volume.",
  },
  {
    id: "alphabetical",
    label: "Alphabetical (A–Z)",
    shortLabel: "A–Z",
    description: "Standard alphabetical order.",
  },
];

const PRIORITY_IDS = new Set<string>(PORTFOLIO_PRIORITIES.map((p) => p.id));

export function normalizePortfolioPriority(value: unknown): PortfolioPriority {
  if (typeof value === "string" && PRIORITY_IDS.has(value)) {
    return value as PortfolioPriority;
  }
  return "soonest_expiring";
}

export function getPortfolioPriorityMeta(
  value: unknown
): PortfolioPriorityMeta {
  const id = normalizePortfolioPriority(value);
  return (
    PORTFOLIO_PRIORITIES.find((p) => p.id === id) || PORTFOLIO_PRIORITIES[0]
  );
}

function toTimestamp(val: Date | string | null | undefined): number | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function sortDomainsByPriority<
  T extends {
    name: string;
    askingPrice?: number | null;
    expiresAt?: Date | string | null;
  },
>(items: T[], priority: PortfolioPriority): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (priority === "soonest_expiring") {
      const ta = toTimestamp(a.expiresAt);
      const tb = toTimestamp(b.expiresAt);
      if (ta !== null && tb !== null && ta !== tb) return ta - tb;
      if (ta !== null && tb === null) return -1;
      if (ta === null && tb !== null) return 1;
      const pa = a.askingPrice ?? -1;
      const pb = b.askingPrice ?? -1;
      if (pa !== pb) return pb - pa;
      return a.name.localeCompare(b.name);
    }

    if (priority === "highest_price") {
      const pa =
        a.askingPrice && a.askingPrice > 0 ? a.askingPrice : null;
      const pb =
        b.askingPrice && b.askingPrice > 0 ? b.askingPrice : null;
      if (pa !== null && pb !== null && pa !== pb) return pb - pa;
      if (pa !== null && pb === null) return -1;
      if (pa === null && pb !== null) return 1;
      const ta = toTimestamp(a.expiresAt);
      const tb = toTimestamp(b.expiresAt);
      if (ta !== null && tb !== null && ta !== tb) return ta - tb;
      return a.name.localeCompare(b.name);
    }

    if (priority === "lowest_price") {
      const pa =
        a.askingPrice && a.askingPrice > 0 ? a.askingPrice : null;
      const pb =
        b.askingPrice && b.askingPrice > 0 ? b.askingPrice : null;
      if (pa !== null && pb !== null && pa !== pb) return pa - pb;
      if (pa !== null && pb === null) return -1;
      if (pa === null && pb !== null) return 1;
      const ta = toTimestamp(a.expiresAt);
      const tb = toTimestamp(b.expiresAt);
      if (ta !== null && tb !== null && ta !== tb) return ta - tb;
      return a.name.localeCompare(b.name);
    }

    return a.name.localeCompare(b.name);
  });
  return copy;
}

export function prismaOrderByForPriority(priority: PortfolioPriority) {
  switch (priority) {
    case "highest_price":
      return [
        { askingPrice: { sort: "desc" as const, nulls: "last" as const } },
        { expiresAt: { sort: "asc" as const, nulls: "last" as const } },
        { name: "asc" as const },
      ];
    case "lowest_price":
      return [
        { askingPrice: { sort: "asc" as const, nulls: "last" as const } },
        { expiresAt: { sort: "asc" as const, nulls: "last" as const } },
        { name: "asc" as const },
      ];
    case "alphabetical":
      return [{ name: "asc" as const }];
    case "soonest_expiring":
    default:
      return [
        { expiresAt: { sort: "asc" as const, nulls: "last" as const } },
        { askingPrice: { sort: "desc" as const, nulls: "last" as const } },
        { createdAt: "asc" as const },
      ];
  }
}

export type OutreachStyle =
  | "direct_owner"
  | "ultra_short"
  | "soft_inquiry"
  | "brand_upgrade"
  | "quick_sale";

export interface OutreachStyleMeta {
  id: OutreachStyle;
  label: string;
  badge: string;
  description: string;
  wordTarget: string;
  promptGuidance: string;
  followUpGuidance: string;
}

export const OUTREACH_STYLES: OutreachStyleMeta[] = [
  {
    id: "direct_owner",
    label: "Direct Owner",
    badge: "Direct Owner",
    description:
      "Balanced 1-to-1 owner note stating the BIN price clearly and inviting them to buy or reply.",
    wordTarget: "65-105 words",
    promptGuidance:
      "Style: Direct Owner. Keep it balanced, polite, and straightforward — clearly mention the asking price (if listed) and invite them to visit the domain directly in their browser to buy it now or reply with questions.",
    followUpGuidance:
      "Style: Direct Owner follow-up. 2-3 calm sentences bumping the note and mentioning the price if listed.",
  },
  {
    id: "ultra_short",
    label: "Ultra-Short (2–3 Lines)",
    badge: "Ultra-Short",
    description:
      "Minimalist 35–55 word founder note with zero fluff for maximum reply rate.",
    wordTarget: "35-55 words",
    promptGuidance:
      "Style: Ultra-Short Founder Note. Write strictly 2-3 crisp sentences (35-55 words total). Zero fluff, no long intro, no extra pleasantries. State that you own the domain, include the asking price if available, and ask if it's relevant.",
    followUpGuidance:
      "Style: Ultra-Short follow-up. Strictly 1-2 short sentences (20-35 words). Simple polite bump.",
  },
  {
    id: "soft_inquiry",
    label: "Soft Inquiry (Question-First)",
    badge: "Soft Inquiry",
    description:
      "Low-friction question without pushing price upfront — starts a conversation before negotiating.",
    wordTarget: "45-80 words",
    promptGuidance:
      "Style: Soft Inquiry (Question-First). Do NOT lead with or push a hard asking price upfront — keep it conversational and exploratory. Mention you own the domain and ask a brief low-friction question like whether acquiring it would ever make sense for their brand.",
    followUpGuidance:
      "Style: Soft Inquiry follow-up. Gently ask if they'd be open to a quick chat about the domain before you list it elsewhere publicly.",
  },
  {
    id: "brand_upgrade",
    label: "Brand & SEO Upgrade",
    badge: "Brand Upgrade",
    description:
      "Consultative angle focused on stopping traffic leakage, email confusion, and strengthening brand trust.",
    wordTarget: "75-115 words",
    promptGuidance:
      "Style: Brand & SEO Upgrade. Take a calm, consultative angle focused on practical business benefits: reducing type-in/referral traffic leakage, preventing customer email confusion, and presenting a stronger, cleaner brand. Avoid hype or exaggerated SEO promises.",
    followUpGuidance:
      "Style: Brand Upgrade follow-up. Briefly reiterate that keeping the brand clean and avoiding lost direct traffic is the main reason you reached out first.",
  },
  {
    id: "quick_sale",
    label: "Quick Sale / Wholesale",
    badge: "Quick Sale",
    description:
      "Direct investor-to-buyer note emphasizing straightforward pricing and fast transfer for portfolio pruning.",
    wordTarget: "55-90 words",
    promptGuidance:
      "Style: Quick Sale / Portfolio Pruning. Frame this plainly as an individual investor thinning out their portfolio and offering a straightforward, reasonable price for a smooth, fast transfer — factual, honest, zero fake urgency or countdown pressure.",
    followUpGuidance:
      "Style: Quick Sale follow-up. Brief note checking if they'd like to grab it at the listed/reasonable price before you move on to other outreach.",
  },
];

const OUTREACH_STYLE_IDS = new Set<string>(OUTREACH_STYLES.map((s) => s.id));

export function normalizeOutreachStyle(value: unknown): OutreachStyle {
  if (typeof value === "string" && OUTREACH_STYLE_IDS.has(value)) {
    return value as OutreachStyle;
  }
  return "direct_owner";
}

export function getOutreachStyleMeta(value: unknown): OutreachStyleMeta {
  const id = normalizeOutreachStyle(value);
  return OUTREACH_STYLES.find((s) => s.id === id) || OUTREACH_STYLES[0];
}

export function sanitizeCustomInstructions(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 400);
  return trimmed.length > 0 ? trimmed : null;
}
