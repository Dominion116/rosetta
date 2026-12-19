import type { Anchor } from "../engine";

export type Sample = { name: string; bytes: Uint8Array };

export type AnalyserKind =
  | "alignment"
  | "strings"
  | "record-period"
  | "count"
  | "size"
  | "offset"
  | "checksum"
  | "number-type"
  | "timestamp"
  | "entropy"
  | "anchor";

export type Finding = {
  id: string;
  kind: AnalyserKind;
  text: string;
  byteStart?: number;
  byteEnd?: number;
  confidence?: number;
  data?: Record<string, unknown>;
};

export type AnalyserContext = {
  files: Sample[];
  anchors: Anchor[];
  findings: Finding[];
  period?: number;
  headerSize?: number;
  checksumTrailerBytes?: number;
  timestampOffset?: number;
  timestampWidth?: number;
  add: (kind: AnalyserKind, text: string, extra?: Partial<Finding>) => void;
};
