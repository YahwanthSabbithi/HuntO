const TRACKING_PARAM =
  /^(utm_|gh_src$|gh_jid$|lever-|ref$|source$|trk|mc_|fbclid$|gclid$|igshid$)/i;

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "you", "your", "our", "will", "this", "that",
  "from", "are", "have", "has", "was", "were", "job", "role", "work", "using",
  "use", "into", "about", "their", "they", "who", "what", "when", "where",
  "which", "able", "including", "such", "than", "then", "them", "been", "being",
  "over", "under", "within", "across", "other", "also", "can", "may", "not",
]);

export function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const cleaned = value.trim().replace(/\s+/g, " ");
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h\d|li|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function tokens(value: string): string[] {
  return normalizeKey(value)
    .split(" ")
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function jaccard(left: string[], right: string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function textIncludes(haystack: string, needle: string): boolean {
  const cleaned = needle.trim();
  if (!cleaned) return false;
  if (cleaned.length <= 3) {
    const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(haystack);
  }
  const hay = haystack.toLowerCase();
  const target = cleaned.toLowerCase();
  if (hay.includes(target)) return true;
  const compact = (value: string) => value.replace(/[^a-z0-9+#]+/g, "");
  const compactNeedle = compact(target);
  return compactNeedle.length >= 4 && compact(hay).includes(compactNeedle);
}

export function canonicalUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    url.hash = "";
    const kept = new URLSearchParams();
    for (const [key, item] of url.searchParams.entries()) {
      if (!TRACKING_PARAM.test(key)) kept.append(key, item);
    }
    url.search = kept.toString() ? `?${kept.toString()}` : "";
    url.hostname = url.hostname.toLowerCase();
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString();
  } catch {
    return trimmed;
  }
}

export function fingerprint(parts: string[]): string {
  const text = parts.map((part) => normalizeKey(part)).join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + index;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function asIsoDate(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 10_000_000_000 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseSalary(text: string): { text: string; min: number | null; max: number | null } {
  const source = text.replace(/,/g, "");
  const range = source.match(
    /(?:\$|usd\s*)?(\d{2,6})(?:\s?k)?\s*(?:-|–|—|to)\s*(?:\$|usd\s*)?(\d{2,6})(?:\s?k)?/i,
  );
  const toNumber = (raw: string, group: string) => {
    const amount = Number(raw);
    if (!Number.isFinite(amount)) return null;
    return /k/i.test(group) || amount < 1000 ? Math.round(amount < 1000 ? amount * 1000 : amount) : Math.round(amount);
  };
  if (range) {
    const minGroup = range[0].split(/-|–|—|to/i)[0] ?? "";
    const maxGroup = range[0].split(/-|–|—|to/i)[1] ?? "";
    const min = toNumber(range[1] ?? "", minGroup);
    const max = toNumber(range[2] ?? "", maxGroup);
    return { text: range[0].trim(), min, max };
  }
  const single = source.match(/(?:\$|usd\s*)(\d{2,6})(\s?k)?/i);
  if (!single) return { text: "", min: null, max: null };
  const amount = toNumber(single[1] ?? "", single[0]);
  return { text: single[0].trim(), min: amount, max: amount };
}

export function inferWorkMode(location: string, description: string, explicit = ""): string {
  const blob = `${explicit} ${location} ${description}`.toLowerCase();
  const remote = /\bremote\b/.test(blob);
  const hybrid = /\bhybrid\b/.test(blob);
  const onsite = /\bon-?site\b|\bin[- ]office\b/.test(blob);
  if (hybrid || (remote && onsite)) return "hybrid";
  if (remote) return "remote";
  if (onsite) return "onsite";
  return "unknown";
}

export function normalizeEmployment(value: string): string {
  const text = value.toLowerCase();
  if (/intern/.test(text)) return "internship";
  if (/contract|freelance|temporary|temp\b/.test(text)) return "contract";
  if (/part[- ]?time/.test(text)) return "part_time";
  if (/full[- ]?time/.test(text)) return "full_time";
  return "";
}

export function parseYearsRequirement(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years|yrs)\b/i);
  if (!match?.[1]) return null;
  const years = Number(match[1]);
  return Number.isFinite(years) ? years : null;
}

export function classifyIndustry(text: string): string {
  const blob = text.toLowerCase();
  const rules: [string, RegExp][] = [
    ["healthcare", /health|clinic|hospital|pharma|medical/],
    ["finance", /fintech|bank|finance|trading|insurance|payments/],
    ["education", /education|university|school|edtech|teacher/],
    ["marketing", /marketing|seo|content|brand|growth/],
    ["sales", /\bsales\b|account executive|business development/],
    ["design", /designer|ux|ui\b|figma|product design/],
    ["data", /data scientist|data analyst|machine learning|analytics|ai\b/],
    ["software", /software|engineer|developer|frontend|backend|full stack|devops/],
    ["operations", /operations|recruit|human resources|customer support|logistics/],
  ];
  for (const [industry, pattern] of rules) {
    if (pattern.test(blob)) return industry;
  }
  return "other";
}

export function publicHttpUrl(value: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "Enter a valid http(s) URL." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, reason: "Only public http(s) URLs are allowed." };
  }
  if (isBlockedHost(url.hostname)) {
    return { ok: false, reason: "Job source URLs must be public addresses." };
  }
  return { ok: true, url };
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "0.0.0.0" ||
    host === "::1"
  ) {
    return true;
  }
  if (host.includes(":")) {
    return host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd");
  }
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return true;
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

interface RobotRule {
  allow: boolean;
  path: string;
}

export function robotsAllows(robotsTxt: string, path: string): boolean {
  const groups: { agents: string[]; rules: RobotRule[] }[] = [];
  let current: { agents: string[]; rules: RobotRule[] } | null = null;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const splitAt = line.indexOf(":");
    if (splitAt < 0) continue;
    const field = line.slice(0, splitAt).trim().toLowerCase();
    const value = line.slice(splitAt + 1).trim();
    if (field === "user-agent") {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      continue;
    }
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      current.rules.push({ allow: field === "allow", path: value });
    }
  }
  const applicable = groups.filter((group) => group.agents.includes("*"));
  const rules = applicable.flatMap((group) => group.rules);
  let winner: RobotRule | null = null;
  for (const rule of rules) {
    if (!rule.path) continue;
    if (path === rule.path || path.startsWith(rule.path)) {
      if (!winner || rule.path.length > winner.path.length) winner = rule;
    }
  }
  return winner ? winner.allow : true;
}

export function robotsCrawlDelaySeconds(robotsTxt: string): number {
  let applies = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const splitAt = line.indexOf(":");
    if (splitAt < 0) continue;
    const field = line.slice(0, splitAt).trim().toLowerCase();
    const value = line.slice(splitAt + 1).trim().toLowerCase();
    if (field === "user-agent") applies = value === "*";
    if (applies && field === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds, 10);
    }
  }
  return 0;
}
