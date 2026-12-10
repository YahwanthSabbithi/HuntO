import { jaccard, normalizeKey, tokens } from "./text";

export interface JobIdentity {
  source: string;
  sourceJobId: string;
  canonicalUrl: string;
  fingerprint: string;
  companyKey: string;
  title: string;
  locationKey: string;
  workMode: string;
}

export type DuplicateReason = "source_id" | "canonical_url" | "fingerprint" | "fuzzy";

export function duplicateReason(existing: JobIdentity, incoming: JobIdentity): DuplicateReason | null {
  if (
    incoming.sourceJobId &&
    existing.source === incoming.source &&
    existing.sourceJobId === incoming.sourceJobId
  ) {
    return "source_id";
  }
  if (incoming.canonicalUrl && existing.canonicalUrl && existing.canonicalUrl === incoming.canonicalUrl) {
    return "canonical_url";
  }
  if (existing.fingerprint && existing.fingerprint === incoming.fingerprint) return "fingerprint";
  if (!existing.companyKey || existing.companyKey !== incoming.companyKey) return null;
  const similarity = jaccard(tokens(existing.title), tokens(incoming.title));
  const sameLocation = existing.locationKey !== "" && existing.locationKey === incoming.locationKey;
  const bothRemote = existing.workMode === "remote" && incoming.workMode === "remote";
  if (sameLocation && similarity >= 0.8) return "fuzzy";
  if (bothRemote && similarity >= 0.9) return "fuzzy";
  return null;
}

export function companyKeyOf(company: string): string {
  return normalizeKey(company);
}
