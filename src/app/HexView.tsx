import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { evidenceByKey } from "../data/site";
import { fieldAtOffset, hex2, type MockFile } from "../mock";

const ROW_H = 28;
const VIEW_H = 252;
const OVERSCAN = 2;

export function HexView({
  file,
  activeFieldId,
  onActiveField,
}: {
  file: MockFile;
  activeFieldId: string | null;
  onActiveField: (id: string | null) => void;
}) {
  const [perRow, setPerRow] = useState(16);
  const rows = Math.max(1, Math.ceil(file.bytes.length / perRow));
  const [scrollTop, setScrollTop] = useState(0);
  const [cursor, setCursor] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setPerRow(el.clientWidth > 0 && el.clientWidth < 430 ? 8 : 16);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setCursor(0);
    setScrollTop(0);
    if (ref.current) ref.current.scrollTop = 0;
  }, [file.id, perRow]);

  const startRow = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const endRow = Math.min(rows, Math.ceil((scrollTop + VIEW_H) / ROW_H) + OVERSCAN);

  const moveCursor = (next: number) => {
    if (!file.bytes.length) return;
    const clamped = Math.max(0, Math.min(file.bytes.length - 1, next));
    setCursor(clamped);
    onActiveField(fieldAtOffset(file, clamped)?.id ?? null);
    const row = Math.floor(clamped / perRow);
    const el = ref.current;
    if (!el) return;
    const top = row * ROW_H;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_H > el.scrollTop + VIEW_H) el.scrollTop = top + ROW_H - VIEW_H;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = cursor + 1;
    else if (e.key === "ArrowLeft") next = cursor - 1;
    else if (e.key === "ArrowDown") next = cursor + perRow;
    else if (e.key === "ArrowUp") next = cursor - perRow;
    else if (e.key === "PageDown") next = cursor + perRow * 8;
    else if (e.key === "PageUp") next = cursor - perRow * 8;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = file.bytes.length - 1;
    if (next !== null) {
      e.preventDefault();
      moveCursor(next);
    }
  };

  const visible = [];
  for (let r = startRow; r < endRow; r++) {
    const rowStart = r * perRow;
    const rowBytes = file.bytes.slice(rowStart, rowStart + perRow);
    visible.push(
      <div key={r} className="hexview__row" style={{ top: r * ROW_H, height: ROW_H }} role="row">
        <span className="hexview__offset mono tnum" aria-hidden="true">
          {rowStart.toString(16).toUpperCase().padStart(4, "0")}
        </span>
        {Array.from(rowBytes, (byte, c) => {
          const offset = rowStart + c;
          const field = fieldAtOffset(file, offset);
          const ev = field?.evidence ?? "unexplained";
          const level = evidenceByKey(ev);
          return (
            <span
              key={c}
              role="gridcell"
              className={`hexview__byte ev pat ev--${ev}`}
              data-active={field !== undefined && field.id === activeFieldId}
              data-cursor={offset === cursor}
              aria-label={`Byte 0x${offset.toString(16).toUpperCase()} is ${hex2(byte)}, ${level.name}`}
              onPointerEnter={() => {
                setCursor(offset);
                onActiveField(field?.id ?? null);
              }}
              onClick={() => {
                setCursor(offset);
                onActiveField(field?.id ?? null);
              }}
            >
              {hex2(byte)}
            </span>
          );
        })}
      </div>,
    );
  }

  return (
    <div
      ref={ref}
      className="hexview mono tnum"
      style={{ height: VIEW_H }}
      tabIndex={0}
      role="grid"
      aria-label={`${file.name}, ${file.bytes.length} bytes. Use arrow keys, Page Up, Page Down, Home and End to move through the bytes.`}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      onKeyDown={onKeyDown}
    >
      <div className="hexview__inner" style={{ height: rows * ROW_H }}>
        {visible}
      </div>
    </div>
  );
}
