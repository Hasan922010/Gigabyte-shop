import React from "react";
import { Plus } from "lucide-react";

interface Option {
  value: string | number;
  label: string;
}

interface ReferenceSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  required?: boolean;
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
  className = "w-full",
  onCreateClick,
  createTitle = "Yangi yaratish",
}) => (
  <div className={`flex items-center gap-1 ${className}`}>
    <select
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

