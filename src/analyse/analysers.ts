import { adler32, crc16Arc, crc16CcittFalse, crc16Modbus, crc32, sum8, xor8, type ChecksumAlgorithm } from "../engine";
import { commonPrefix, commonSuffix, hex, mean, median, minLength, readInt, readUint } from "./helpers";
import type { AnalyserContext, Finding } from "./types";

export function alignmentAnalyser(ctx: AnalyserContext): void {
  const { files } = ctx;
  if (files.length === 0) return;
  const prefix = commonPrefix(files);
  const suffix = commonSuffix(files);
  if (prefix > 0) {
    ctx.add("alignment", `All ${files.length} files share a common prefix of ${prefix} bytes: ${hex(files[0]!.bytes, 0, Math.min(prefix, 16))}${prefix > 16 ? " …" : ""}.`, {
      byteStart: 0,
      byteEnd: prefix,
      confidence: 0.95,
      data: { prefixLength: prefix },
    });
  }
  if (suffix > 0 && suffix !== prefix) {
    ctx.add("alignment", `All ${files.length} files share a common suffix of ${suffix} bytes.`, {
      byteStart: Math.max(0, (files[0]!.bytes.length ?? 0) - suffix),
      confidence: 0.85,
      data: { suffixLength: suffix },
    });
  }
  // Constant byte offsets just past the common prefix, comparing equal-length records later.
  const limit = Math.min(minLength(files), 64);
  const constantRanges: [number, number][] = [];
  let start = -1;
  for (let i = 0; i < limit; i++) {
    const b = files[0]!.bytes[i];
    const constant = files.every((f) => f.bytes[i] === b);
    if (constant && start < 0) start = i;
    if (!constant && start >= 0) {
      if (i - start >= 2) constantRanges.push([start, i]);
      start = -1;
    }
  }
  if (start >= 0 && limit - start >= 2) constantRanges.push([start, limit]);
  for (const [a, b] of constantRanges.slice(0, 4)) {
    if (a === 0 && b <= prefix) continue;
    ctx.add("alignment", `Bytes 0x${a.toString(16).padStart(4, "0")}–0x${(b - 1).toString(16).padStart(4, "0")} are identical in every file: ${hex(files[0]!.bytes, a, Math.min(b - a, 8))}.`, {
      byteStart: a,
      byteEnd: b,
      confidence: 0.8,
    });
  }
}

export function stringsAnalyser(ctx: AnalyserContext): void {
  const { files } = ctx;
  if (files.length === 0) return;
  const found = new Map<string, { offset: number; text: string; length: number; files: number }>();
  for (const file of files) {
    const bytes = file.bytes;
    let runStart = -1;
    for (let i = 0; i <= bytes.length; i++) {
      const b = i < bytes.length ? (bytes[i] as number) : 0;
      const printable = b >= 0x20 && b <= 0x7e;
      if (printable && runStart < 0) runStart = i;
      if (!printable && runStart >= 0) {
        const length = i - runStart;
        if (length >= 4) {
          const text = String.fromCharCode(...bytes.slice(runStart, i));
          const key = `${runStart}:${text}`;
          const existing = found.get(key);
          if (existing) existing.files++;
          else found.set(key, { offset: runStart, text, length, files: 1 });
        }
        runStart = -1;
      }
    }
  }
  // Keep strings that repeat across files (or sit at the start of every file), so random
  // printable bytes inside binary records do not flood the digest.
  const useful = [...found.values()]
    .filter((s) => s.files === files.length || (s.offset < 16 && s.files >= Math.max(2, files.length - 1)))
    .sort((a, b) => b.files - a.files || a.offset - b.offset)
    .slice(0, 8);
  for (const s of useful) {
    ctx.add("strings", `ASCII string "${s.text.slice(0, 40)}" at 0x${s.offset.toString(16).padStart(4, "0")} (${s.length} bytes).`, {
      byteStart: s.offset,
      byteEnd: s.offset + s.length,
      confidence: 0.9,
      data: { text: s.text },
    });
  }
}

export function recordPeriodAnalyser(ctx: AnalyserContext): void {
  const { files } = ctx;
  if (files.length === 0) return;
  const trailer = ctx.checksumTrailerBytes ?? 0;
  const limit = Math.min(128, Math.floor(Math.max(0, minLength(files) - trailer) / 2));
  const scores: { period: number; eq: number }[] = [];
  for (let p = 2; p <= limit; p++) {
    let equal = 0;
    let total = 0;
    for (const file of files) {
      const bytes = file.bytes;
      const end = bytes.length - trailer;
      for (let i = 0; i + p < end; i++) {
        total++;
        if (bytes[i] === bytes[i + p]) equal++;
      }
    }
    scores.push({ period: p, eq: total ? equal / total : 0 });
  }
  scores.sort((a, b) => b.eq - a.eq);
  const best = scores[0];
  if (!best || best.eq < 0.15) return;
  // Prefer the smallest period with nearly the same match rate (avoids reporting 16 when 8 is the record).
  let chosen = best;
  for (const candidate of scores) {
    if (candidate.period < chosen.period && chosen.period % candidate.period === 0 && candidate.eq >= best.eq * 0.85) {
      chosen = candidate;
    }
  }
  ctx.period = chosen.period;
  ctx.add("record-period", `Records repeat every ${chosen.period} bytes: ${(chosen.eq * 100).toFixed(0)}% of bytes equal the byte ${chosen.period} positions later across ${files.length} files.`, {
    confidence: Math.min(0.99, chosen.eq + 0.3),
    data: { period: chosen.period, equality: Number(chosen.eq.toFixed(3)) },
  });
}

export function countsAnalyser(ctx: AnalyserContext): void {
  const { files, period } = ctx;
  if (!period || files.length === 0) return;
  const trailer = ctx.checksumTrailerBytes ?? 0;
  const minLen = minLength(files);
  const maxHeader = Math.min(64, minLen);
  const dataSize = (f: { bytes: Uint8Array }) => f.bytes.length - trailer;
  // Header sizes where (data size - h) divides evenly by the period in every file.
  const headerCandidates: number[] = [];
  for (let h = 0; h <= maxHeader; h++) {
    if (files.every((f) => (dataSize(f) - h) % period === 0 && dataSize(f) >= h + period)) headerCandidates.push(h);
  }
  for (const h of headerCandidates) {
    const matches: { off: number; width: number; endian: "le" | "be" }[] = [];
    for (const width of [4, 2, 1] as const) {
      for (const endian of ["le", "be"] as const) {
        for (let off = 0; off + width <= Math.min(maxHeader, minLen); off++) {
          if (off >= h && h > 0) continue;
          const values = files.map((f) => readUint(f.bytes, off, width, endian));
          const expected = files.map((f) => (dataSize(f) - h) / period);
          if (values.every((v, i) => v === expected[i]) && values.some((v) => v !== values[0] || values.length === 1)) {
            matches.push({ off, width, endian });
          }
        }
      }
    }
    if (matches.length > 0) {
      // Prefer the widest matching integer field (a u16 whose high byte is zero also fits a u8),
      // then aligned offsets, then little-endian.
      matches.sort(
        (a, b) =>
          b.width - a.width ||
          Number(b.off % b.width === 0) - Number(a.off % a.width === 0) ||
          Number(a.endian === "le" ? 0 : 1) - Number(b.endian === "le" ? 0 : 1) ||
          a.off - b.off,
      );
      const best = matches[0]!;
      ctx.headerSize = h;
      ctx.add("count", `u${best.width * 8} ${best.endian.toUpperCase()} at 0x${best.off.toString(16).padStart(4, "0")} equals the record count: (file size − ${h}${trailer ? ` − ${trailer}` : ""}) / ${period} in every file.`, {
        byteStart: best.off,
        byteEnd: best.off + best.width,
        confidence: 0.98,
        data: { offset: best.off, width: best.width, endian: best.endian, headerSize: h, period, countOffset: best.off },
      });
      ctx.add("size", `File size = ${h} + ${period} × record count${trailer ? ` + ${trailer} trailing checksum bytes` : ""}. Data starts at 0x${h.toString(16).padStart(4, "0")}.`, {
        byteStart: h,
        confidence: 0.9,
        data: { headerSize: h, period },
      });
      return;
    }
  }
  // If no count field, still report the smallest header alignment if there is one beyond zero.
  const h = headerCandidates.find((c) => c > 0);
  if (h !== undefined) {
    ctx.headerSize = h;
    ctx.add("size", `Data starts at 0x${h.toString(16).padStart(4, "0")}; the rest is a multiple of ${period} bytes in every file.`, {
      byteStart: h,
      confidence: 0.7,
      data: { headerSize: h, period },
    });
  }
}

export function sizeRelationsAnalyser(ctx: AnalyserContext): void {
  const { files, period, headerSize } = ctx;
  if (files.length === 0) return;
  if (period && headerSize !== undefined) {
    const trailer = ctx.checksumTrailerBytes ?? 0;
    ctx.add("size", `Training file sizes range from ${Math.min(...files.map((f) => f.bytes.length))} to ${Math.max(...files.map((f) => f.bytes.length))} bytes; all equal ${headerSize} + ${period} × n${trailer ? ` + ${trailer}` : ""}.`, {
      confidence: 0.85,
      data: { headerSize, period },
    });
  }
  // Integers equal to file size or bytes remaining.
  const minLen = minLength(files);
  for (const width of [2, 4] as const) {
    for (const endian of ["le", "be"] as const) {
      for (let off = 0; off + width <= Math.min(64, minLen); off++) {
        const values = files.map((f) => readUint(f.bytes, off, width, endian));
        if (values.every((v, i) => v === files[i]!.bytes.length)) {
          ctx.add("size", `u${width * 8} ${endian.toUpperCase()} at 0x${off.toString(16).padStart(4, "0")} equals the file size in every file.`, {
            byteStart: off,
            byteEnd: off + width,
            confidence: 0.85,
          });
          return;
        }
      }
    }
  }
}

export function offsetsAnalyser(ctx: AnalyserContext): void {
  const { files, headerSize } = ctx;
  if (files.length === 0 || headerSize === undefined || headerSize === 0) return;
  const minLen = minLength(files);
  for (const width of [2, 4] as const) {
    for (const endian of ["le", "be"] as const) {
      for (let off = 0; off + width <= Math.min(64, minLen); off++) {
        const values = files.map((f) => readUint(f.bytes, off, width, endian));
        if (values.every((v) => v === headerSize)) {
          ctx.add("offset", `u${width * 8} ${endian.toUpperCase()} at 0x${off.toString(16).padStart(4, "0")} points at the data start (0x${headerSize.toString(16).padStart(4, "0")}).`, {
            byteStart: off,
            byteEnd: off + width,
            confidence: 0.8,
          });
          return;
        }
      }
    }
  }
}

export function checksumsAnalyser(ctx: AnalyserContext): void {
  const { files } = ctx;
  if (files.length === 0) return;
  const algorithms: { name: ChecksumAlgorithm; width: number; fn: (b: Uint8Array) => number }[] = [
    { name: "crc32", width: 4, fn: crc32 },
    { name: "adler32", width: 4, fn: adler32 },
    { name: "crc16-ccitt-false", width: 2, fn: crc16CcittFalse },
    { name: "crc16-modbus", width: 2, fn: crc16Modbus },
    { name: "crc16-arc", width: 2, fn: crc16Arc },
    { name: "sum8", width: 1, fn: sum8 },
    { name: "xor8", width: 1, fn: xor8 },
  ];
  for (const alg of algorithms) {
    for (const endian of ["le", "be"] as const) {
      let matches = 0;
      for (const file of files) {
        const bytes = file.bytes;
        if (bytes.length <= alg.width) continue;
        const stored = readUint(bytes, bytes.length - alg.width, alg.width, endian);
        const computed = alg.fn(bytes.subarray(0, bytes.length - alg.width));
        if (stored === computed) matches++;
      }
      if (matches === files.length) {
        ctx.checksumTrailerBytes = alg.width;
        ctx.add("checksum", `${alg.name} of bytes 0x0000 to the last ${alg.width} bytes matches the trailing u${alg.width * 8} ${endian.toUpperCase()} in every file.`, {
          byteStart: 0,
          byteEnd: files[0]!.bytes.length - alg.width,
          confidence: 0.99,
          data: { algorithm: alg.name, width: alg.width, endian },
        });
        return;
      }
    }
  }
}

function columnValues(ctx: AnalyserContext, offset: number, width: number, endian: "le" | "be", signed: boolean): number[] {
  const { files, period, headerSize } = ctx;
  if (!period) return [];
  const values: number[] = [];
  const start = headerSize ?? 0;
  const trailer = ctx.checksumTrailerBytes ?? 0;
  for (const file of files) {
    for (let off = start + offset; off + width <= file.bytes.length - trailer; off += period) {
      values.push(readInt(file.bytes, off, width, endian, signed));
    }
  }
  return values;
}

export function timestampsAnalyser(ctx: AnalyserContext): void {
  const { period } = ctx;
  if (!period) return;
  for (let r = 0; r + 4 <= period; r++) {
    for (const endian of ["le", "be"] as const) {
      const values = columnValues(ctx, r, 4, endian, false);
      if (values.length < 4) continue;
      const min = Math.min(...values);
      const max = Math.max(...values);
      if (min < 946684800 || max > 2208988800) continue; // 2000 to 2040 in unix seconds
      let increasing = 0;
      for (let i = 1; i < values.length; i++) if ((values[i] as number) > (values[i - 1] as number)) increasing++;
      if (increasing / (values.length - 1) < 0.8) continue;
      const deltas: number[] = [];
      for (let i = 1; i < values.length; i++) deltas.push((values[i] as number) - (values[i - 1] as number));
      const step = median(deltas.filter((d) => d > 0));
      const date = new Date((values[0] as number) * 1000).toISOString().slice(0, 10);
      ctx.timestampOffset = r;
      ctx.timestampWidth = 4;
      ctx.add("timestamp", `u32 ${endian.toUpperCase()} at record offset ${r} is increasing unix seconds (starts ${date}, step about ${Math.round(step)} s): looks like a timestamp.`, {
        confidence: 0.95,
        data: { recordOffset: r, width: 4, endian, epoch: "unix-s", step },
      });
      return;
    }
  }
}

export function numberTypesAnalyser(ctx: AnalyserContext): void {
  const { period, headerSize } = ctx;
  if (!period) return;
  const start = headerSize ?? 0;
  const tsStart = ctx.timestampOffset;
  const tsEnd = tsStart !== undefined ? tsStart + (ctx.timestampWidth ?? 4) : -1;
  const overlapsTs = (r: number, width: number) => tsStart !== undefined && r < tsEnd && r + width > tsStart;

  // Smooth single-byte candidates, computed before 2-byte columns so a 2-byte field can win over its bytes.
  const smoothU8: { r: number; min: number; max: number; medDiff: number }[] = [];
  for (let r = 0; r < period; r++) {
    const values = columnValues(ctx, r, 1, "le", false);
    if (values.length < 4) continue;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const distinct = new Set(values).size;
    if (distinct < 3 || min < 0 || max > 100) continue;
    const diffs: number[] = [];
    for (let i = 1; i < values.length; i++) diffs.push(Math.abs((values[i] as number) - (values[i - 1] as number)));
    const medDiff = median(diffs);
    if (medDiff <= (max - min) * 0.5) smoothU8.push({ r, min, max, medDiff });
  }
  const smoothByteOffsets = new Set(smoothU8.map((s) => s.r));

  // Smooth 2-byte signed columns, skipping the timestamp and columns already explained as two u8s.
  const chosenS16: { r: number; endian: "le" | "be"; min: number; max: number; medDiff: number }[] = [];
  const usedS16 = new Set<number>();
  for (let r = 0; r + 2 <= period; r++) {
    if (r % 2 !== 0) continue;
    if (overlapsTs(r, 2)) continue;
    if (smoothByteOffsets.has(r)) continue;
    for (const endian of ["le", "be"] as const) {
      const values = columnValues(ctx, r, 2, endian, true);
      if (values.length < 4) continue;
      const min = Math.min(...values);
      const max = Math.max(...values);
      const range = max - min;
      if (range <= 0) continue;
      const diffs: number[] = [];
      for (let i = 1; i < values.length; i++) diffs.push(Math.abs((values[i] as number) - (values[i - 1] as number)));
      const medDiff = median(diffs);
      if (medDiff < range * 0.25 && Math.abs(mean(values)) > range) {
        chosenS16.push({ r, endian, min, max, medDiff });
        usedS16.add(r);
        usedS16.add(r + 1);
        break;
      }
    }
  }

  // Constant single bytes inside records (ignoring bytes inside the timestamp).
  for (let r = 0; r < period; r++) {
    if (overlapsTs(r, 1) || usedS16.has(r)) continue;
    const bytes = columnValues(ctx, r, 1, "le", false);
    if (bytes.length >= 4 && new Set(bytes).size === 1) {
      ctx.add("number-type", `u8 at record offset ${r} is constant ${bytes[0]} in every record.`, {
        confidence: 0.85,
        data: { recordOffset: r, width: 1, constant: bytes[0] },
      });
    }
  }
  for (const s of chosenS16) {
    ctx.add("number-type", `s16 ${s.endian.toUpperCase()} at record offset ${s.r} is smooth: values ${s.min} to ${s.max}, median step ${Math.round(s.medDiff)}; likely a scaled reading (for example × 0.01).`, {
      confidence: 0.85,
      data: { recordOffset: s.r, width: 2, endian: s.endian, signed: true, min: s.min, max: s.max },
    });
  }
  for (const s of smoothU8) {
    if (overlapsTs(s.r, 1) || usedS16.has(s.r)) continue;
    ctx.add("number-type", `u8 at record offset ${s.r} is smooth between ${s.min} and ${s.max} (median step ${s.medDiff}); likely a small scaled or percentage column.`, {
      confidence: 0.75,
      data: { recordOffset: s.r, width: 1, min: s.min, max: s.max },
    });
  }
  if (start > 0) {
    ctx.add("offset", `Header is ${start} bytes; records begin at 0x${start.toString(16).padStart(4, "0")}.`, {
      byteStart: start,
      confidence: 0.8,
      data: { headerSize: start },
    });
  }
}

export function entropyAnalyser(ctx: AnalyserContext): void {
  const { files } = ctx;
  if (files.length === 0) return;
  const bytes = files[0]!.bytes;
  const signatures: [string, number[]][] = [
    ["gzip", [0x1f, 0x8b]],
    ["zlib", [0x78, 0x9c]],
    ["zip", [0x50, 0x4b, 0x03, 0x04]],
    ["bzip2", [0x42, 0x5a, 0x68]],
    ["xz", [0xfd, 0x37, 0x7a, 0x58, 0x5a]],
    ["zstd", [0x28, 0xb5, 0x2f, 0xfd]],
  ];
  for (const [name, sig] of signatures) {
    for (let i = 0; i + sig.length <= bytes.length; i++) {
      if (sig.every((b, j) => bytes[i + j] === b)) {
        ctx.add("entropy", `Known ${name} compression signature at 0x${i.toString(16).padStart(4, "0")}. Rosetta stops at this border.`, {
          byteStart: i,
          byteEnd: i + sig.length,
          confidence: 0.95,
          data: { compression: name },
        });
        return;
      }
    }
  }
  const window = Math.min(256, bytes.length);
  for (let start = 0; start + window <= bytes.length; start += window) {
    const counts = new Array<number>(256).fill(0);
    for (let i = 0; i < window; i++) counts[bytes[start + i] as number]!++;
    let entropy = 0;
    for (const c of counts) {
      if (c > 0) {
        const p = c / window;
        entropy -= p * Math.log2(p);
      }
    }
    if (entropy > 7.5) {
      ctx.add("entropy", `High entropy (${entropy.toFixed(2)} bits per byte) at 0x${start.toString(16).padStart(4, "0")}–0x${(start + window - 1).toString(16).padStart(4, "0")}; likely compressed or encrypted.`, {
        byteStart: start,
        byteEnd: start + window,
        confidence: 0.8,
        data: { entropy: Number(entropy.toFixed(2)) },
      });
      return;
    }
  }
}

export function anchorSearchAnalyser(ctx: AnalyserContext): void {
  const { files, anchors } = ctx;
  for (const anchor of anchors) {
    const sample = files[anchor.sample];
    if (!sample) continue;
    const text = anchor.value.trim();
    const numeric = Number(text);
    const bytes = sample.bytes;
    if (Number.isFinite(numeric) && text !== "") {
      const scales = [1, 0.1, 0.01, 0.001];
      const hits: { offset: number; width: number; endian: "le" | "be"; signed: boolean; scale: number; raw: number }[] = [];
      for (const scale of scales) {
        const target = Math.round(numeric / scale);
        for (const width of [1, 2, 4] as const) {
          for (const endian of ["le", "be"] as const) {
            for (const signed of [true, false]) {
              for (let off = 0; off + width <= bytes.length && hits.length < 8; off++) {
                if (readInt(bytes, off, width, endian, signed) === target) {
                  // Avoid duplicate matches from the same offset and width.
                  if (!hits.some((h) => h.offset === off && h.width === width)) {
                    hits.push({ offset: off, width, endian, signed, scale, raw: target });
                  }
                }
              }
            }
          }
        }
      }
      if (hits.length > 0) {
        const best = hits.find((h) => h.scale === 0.01) ?? hits[0]!;
        const all = hits.map((h) => h.offset);
        ctx.add("anchor", `Known value ${text}${anchor.label ? ` (${anchor.label})` : ""} found at 0x${best.offset.toString(16).padStart(4, "0")} as ${best.signed ? "i" : "u"}${best.width * 8} ${best.endian.toUpperCase()} × ${best.scale} (raw ${best.raw}).`, {
          byteStart: best.offset,
          byteEnd: best.offset + best.width,
          confidence: 0.95,
          data: { sample: anchor.sample, value: text, hits: all, width: best.width, endian: best.endian, scale: best.scale },
        });
      }
    } else {
      const needle = Uint8Array.from(text, (c) => c.charCodeAt(0));
      if (needle.length >= 2) {
        for (let i = 0; i + needle.length <= bytes.length; i++) {
          if (needle.every((b, j) => bytes[i + j] === b)) {
            ctx.add("anchor", `Known text "${text}" found at 0x${i.toString(16).padStart(4, "0")}.`, {
              byteStart: i,
              byteEnd: i + needle.length,
              confidence: 0.95,
              data: { sample: anchor.sample, value: text, hits: [i] },
            });
            break;
          }
        }
      }
    }
  }
}

export const ANALYSERS: ((ctx: AnalyserContext) => void)[] = [
  alignmentAnalyser,
  stringsAnalyser,
  checksumsAnalyser,
  recordPeriodAnalyser,
  countsAnalyser,
  sizeRelationsAnalyser,
  offsetsAnalyser,
  timestampsAnalyser,
  numberTypesAnalyser,
  entropyAnalyser,
  anchorSearchAnalyser,
];

export function runAnalysersSync(
  files: { name: string; bytes: Uint8Array }[],
  anchors: { sample: number; value: string; label?: string }[] = [],
): Finding[] {
  const findings: Finding[] = [];
  const ctx: AnalyserContext = {
    files,
    anchors: anchors.map((a) => ({ ...a })),
    findings,
    add(kind, text, extra = {}) {
      const id = `${kind}-${findings.filter((f) => f.kind === kind).length + 1}`;
      findings.push({ id, kind, text, ...extra });
    },
  };
  for (const analyser of ANALYSERS) {
    try {
      analyser(ctx);
    } catch {
      // An analyser must never break the loop.
    }
  }
  // Keep the digest bounded: highest confidence first, at most 40 findings.
  return findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (b.f.confidence ?? 0.5) - (a.f.confidence ?? 0.5) || a.i - b.i)
    .slice(0, 40)
    .map((x) => x.f);
}
