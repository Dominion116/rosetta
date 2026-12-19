import { evidenceByKey, type EvidenceKey } from "../data/site";

export function EvidenceChip({ level, codeOnly = false }: { level: EvidenceKey; codeOnly?: boolean }) {
  const l = evidenceByKey(level);
  return <span className={`ev-chip ev pat ev--${level}`}>{codeOnly ? l.code : `${l.code} ${l.name}`}</span>;
}
