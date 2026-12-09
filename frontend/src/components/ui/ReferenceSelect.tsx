import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, X } from "lucide-react";

interface Option {
  value: string | number;
  label: string;
}

export function matches1cQuery(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = haystack.toLowerCase();
  return q.split(/\s+/).every((token) => text.includes(token));
}

interface ReferenceSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  required?: boolean;
  searchable?: boolean;
  className?: string;
  onCreateClick?: () => void;
  createTitle?: string;
}

export const ReferenceSelect: React.FC<ReferenceSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = "Tanlang...",
  required = false,
  searchable = false,
  className = "w-full",
  onCreateClick,
  createTitle = "Yangi yaratish",
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({
    top: 0,
    left: 0,
    width: 240,
    maxHeight: 240,
  });
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedLabel = useMemo(
    () => options.find((o) => String(o.value) === String(value))?.label ?? "",
    [options, value]
  );

  const filtered = useMemo(() => {
    if (!searchable) return options;
    return options.filter((o) => matches1cQuery(o.label, query)).slice(0, 80);
  }, [options, query, searchable]);

  useEffect(() => {
    setHighlight(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const rect = inputRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vv = window.visualViewport;
      const viewHeight = vv ? vv.height : window.innerHeight;
      const spaceBelow = viewHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      if (spaceBelow < 180 && spaceAbove > spaceBelow) {
        setMenuPos({
          bottom: window.innerHeight - rect.top + 4,
          left: rect.left,
          width: rect.width,
          maxHeight: Math.max(120, Math.min(240, spaceAbove)),
        });
      } else {
        setMenuPos({
          top: rect.bottom + 4,
          left: rect.left,
          width: rect.width,
          maxHeight: Math.max(120, Math.min(240, spaceBelow)),
        });
      }
    };
    updatePos();
    const onDocDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!wrapRef.current?.contains(target) && !listRef.current?.contains(target)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", onDocDown);
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    window.visualViewport?.addEventListener("resize", updatePos);
    return () => {
      document.removeEventListener("pointerdown", onDocDown);
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
      window.visualViewport?.removeEventListener("resize", updatePos);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={`flex items-center gap-1 ${className}`}>
      {searchable ? (
        <div className="relative min-w-0 flex-1">
          <input
            tabIndex={-1}
            aria-hidden="true"
            required={required}
            value={value}
            onChange={() => {}}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-label={placeholder}
            value={open ? query : selectedLabel}
            placeholder={placeholder}
            onFocus={() => {
              setQuery("");
              setOpen(true);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            onKeyDown={(e) => {
              if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
                setOpen(true);
                return;
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setHighlight((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHighlight((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && open && filtered[highlight]) {
                e.preventDefault();
                onChange(String(filtered[highlight].value));
                setOpen(false);
                setQuery("");
              } else if (e.key === "Escape") {
                setOpen(false);
                setQuery("");
              }
            }}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 pr-6 text-xs focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
          />
          {value && !open && (
            <button
              type="button"
              aria-label="Tanlovni tozalash"
              onClick={() => {
                onChange("");
                setQuery("");
                setOpen(true);
                inputRef.current?.focus();
              }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3 w-3" />
            </button>
          )}
          {open &&
            createPortal(
              <ul
                ref={listRef}
                role="listbox"
                style={{
                  top: menuPos.top,
                  bottom: menuPos.bottom,
                  left: menuPos.left,
                  width: menuPos.width,
                  maxHeight: menuPos.maxHeight,
                }}
                className="fixed z-[9999] overflow-y-auto rounded-xl border border-slate-300 bg-white py-1 text-xs shadow-xl md:rounded"
              >
                {filtered.length === 0 ? (
                  <li className="px-3 py-2.5 text-slate-500 md:px-2.5 md:py-2">Topilmadi</li>
                ) : (
                  filtered.map((opt, i) => (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={String(opt.value) === String(value)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onChange(String(opt.value));
                        setOpen(false);
                        setQuery("");
                      }}
                      className={`cursor-pointer px-3 py-2.5 md:px-2.5 md:py-1.5 ${
                        i === highlight
                          ? "bg-[#1E40AF] text-white"
                          : String(opt.value) === String(value)
                            ? "bg-blue-50 font-semibold text-slate-900"
                            : "text-slate-800 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </li>
                  ))
                )}
              </ul>,
              document.body
            )}
        </div>
      ) : (
        <select
          aria-label={placeholder}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{placeholder}</option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
      {onCreateClick && (
        <button
          type="button"
          onClick={onCreateClick}
          title={createTitle}
          aria-label={createTitle}
          className="shrink-0 rounded border border-slate-300 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-200 hover:text-[#1E40AF]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

