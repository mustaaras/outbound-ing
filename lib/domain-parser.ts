export interface ParsedDomainRow {
  name: string;
  askingPrice: number | null;
  expiresAt: Date | null;
}

export interface BulkParseResult {
  domains: ParsedDomainRow[];
  invalidLines: string[];
  duplicatesRemoved: number;
}

const DOMAIN_REGEX = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
const HEADER_WORDS = new Set(["domain", "domain name", "domainname", "name", "url", "hostname"]);

export function normalizeDomainName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^["']+|["']+$/g, "")
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .trim();
}

export function isValidDomainName(domain: string): boolean {
  if (!domain || domain.length > 253 || !domain.includes(".")) return false;
  if (domain.includes(" ")) return false;
  const parts = domain.split(".");
  const tld = parts[parts.length - 1];
  if (!/^[a-z]{2,24}$/.test(tld)) return false;
  return DOMAIN_REGEX.test(domain);
}

function parsePrice(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, "").replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function parseDate(raw: string | undefined): Date | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, "");
  if (!cleaned) return null;
  const d = new Date(cleaned);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function splitCsvLine(line: string): string[] {
  const delimiter = line.includes("\t") ? "\t" : line.includes(",") ? "," : line.includes(";") ? ";" : null;
  if (!delimiter) return [line.trim()];
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses pasted text or CSV/TXT content into validated portfolio domain rows.
 * Supported formats per line:
 *  - example.com
 *  - example.com, 2500
 *  - example.com, 2500, 2027-05-01
 *  - tab / semicolon separated equivalents
 */
export function parseBulkDomains(rawInput: string): BulkParseResult {
  const lines = rawInput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seen = new Map<string, ParsedDomainRow>();
  const invalidLines: string[] = [];
  let duplicatesRemoved = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#")) continue;

    const cols = splitCsvLine(line);
    const firstRaw = (cols[0] || "").trim().toLowerCase().replace(/^["']+|["']+$/g, "");
    if (i === 0 && HEADER_WORDS.has(firstRaw)) {
      continue;
    }

    const name = normalizeDomainName(cols[0] || "");
    if (!isValidDomainName(name)) {
      invalidLines.push(line.slice(0, 80));
      continue;
    }

    const askingPrice = parsePrice(cols[1]);
    const expiresAt = parseDate(cols[2]);

    const existing = seen.get(name);
    if (existing) {
      duplicatesRemoved++;
      if (askingPrice && !existing.askingPrice) existing.askingPrice = askingPrice;
      if (expiresAt && !existing.expiresAt) existing.expiresAt = expiresAt;
      continue;
    }

    seen.set(name, { name, askingPrice, expiresAt });
  }

  return {
    domains: Array.from(seen.values()),
    invalidLines: invalidLines.slice(0, 25),
    duplicatesRemoved,
  };
}
