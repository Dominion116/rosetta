export type NavLink = { label: string; href: string; description?: string };
export type NavGroup = { label: string; items: NavLink[] };
export type NavEntry = NavLink | NavGroup;

export const isGroup = (entry: NavEntry): entry is NavGroup => "items" in entry;

export const NAV: NavEntry[] = [
  {
    label: "Product",
    items: [
      { label: "How it works", href: "/#how", description: "Six steps from raw bytes to a table" },
      { label: "Three registers", href: "/#registers", description: "Bytes, structure and meaning, linked" },
      { label: "What you take away", href: "/#outputs", description: "A table, a chart and a reusable format" },
    ],
  },
  {
    label: "Proof",
    items: [
      { label: "Evidence levels", href: "/#evidence", description: "Proven, anchored, consistent, unexplained" },
      { label: "The held-out test", href: "/#how", description: "One file is kept back until the end" },
      { label: "Limits", href: "/#limits", description: "What Rosetta will not attempt" },
    ],
  },
  {
    label: "Examples",
    items: [
      { label: "Galactic SPC spectra", href: "/#examples", description: "Seven real spectrometer files" },
      { label: "Generated formats", href: "/#examples", description: "Formats made up for the benchmark" },
    ],
  },
  { label: "Model", href: "/#nexus" },
  { label: "Docs", href: "/docs" },
  { label: "Workbench", href: "/app" },
];

export type EvidenceKey = "proven" | "anchored" | "consistent" | "unexplained";

export type EvidenceLevel = {
  key: EvidenceKey;
  code: "E3" | "E2" | "E1" | "E0";
  name: string;
  pattern: string;
  short: string;
  rule: string;
  example: string;
};

/** PRD 5.2. Highest first, the order the workbench lists them in. */
export const EVIDENCE: EvidenceLevel[] = [
  {
    key: "proven",
    code: "E3",
    name: "Proven",
    pattern: "Solid",
    short: "Recalculated and correct in every file.",
    rule: "A length, count, offset or checksum that the writer works out again and gets right in every sample, with at least two different values across them.",
    example: "The record count reads 3, 5 and 12 in three files, and each matches the records that follow.",
  },
  {
    key: "anchored",
    code: "E2",
    name: "Anchored",
    pattern: "Dotted edge",
    short: "Matches a value you know from outside the file.",
    rule: "A decoded value equals something you typed in: a reading you remember, a date on a printout, a sample name.",
    example: "You noted 23.41 °C from the logger's screen. It is stored as 2341 at offset 0x15.",
  },
  {
    key: "consistent",
    code: "E1",
    name: "Consistent",
    pattern: "Stripes",
    short: "Parses everywhere and looks plausible, but nothing confirms it.",
    rule: "The field reads cleanly in every sample and passes a plausibility test. Constants and zero padding sit here.",
    example: "A 4-byte value reads as dates in 2019 in every file. Believable, not proven.",
  },
  {
    key: "unexplained",
    code: "E0",
    name: "Unexplained",
    pattern: "Crosshatch",
    short: "Located, not decoded.",
    rule: "Everything else, including raw byte blocks of known length and long runs of small numbers with no anchor.",
    example: "Bytes 0x40 to 0x7F differ in every file and nothing explains them yet.",
  },
];

export const evidenceByKey = (key: EvidenceKey): EvidenceLevel =>
  EVIDENCE.find((level) => level.key === key) ?? (EVIDENCE[3] as EvidenceLevel);
