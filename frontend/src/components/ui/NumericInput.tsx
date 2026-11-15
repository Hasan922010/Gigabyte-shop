import React from "react";

interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value: string | number;
  onValueChange: (raw: string) => void;
  allowDecimal?: boolean;
}

export function formatGroupedNumber(raw: string | number): string {
  const str = String(raw ?? "");
  if (!str) return "";
  const dotIdx = str.indexOf(".");
  const intPart = dotIdx >= 0 ? str.slice(0, dotIdx) : str;
  const decPart = dotIdx >= 0 ? str.slice(dotIdx) : "";
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${groupedInt}${decPart}`;
}

function sanitizeNumericInput(input: string, allowDecimal: boolean): string {
  const normalized = input.replace(/[\s\u00A0]/g, "").replace(/,/g, ".");
  if (!allowDecimal) {
    return normalized.replace(/\D/g, "");
  }
  let hasDot = false;
  let out = "";
  for (const ch of normalized) {
    if (ch >= "0" && ch <= "9") {
      out += ch;
    } else if (ch === "." && !hasDot) {
      hasDot = true;
      out += ch;
    }
  }
  return out;
}

export const NumericInput = React.forwardRef<HTMLInputElement, NumericInputProps>(
  ({ value, onValueChange, allowDecimal = true, ...rest }, ref) => (
    <input
      ref={ref}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      value={formatGroupedNumber(value)}
      onChange={(e) => onValueChange(sanitizeNumericInput(e.target.value, allowDecimal))}
      {...rest}
    />
  )
);

NumericInput.displayName = "NumericInput";

