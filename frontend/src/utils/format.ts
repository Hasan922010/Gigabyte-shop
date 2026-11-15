export function formatUzs(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "0 so'm";
  const num = Number(value);
  if (Number.isNaN(num)) return "0 so'm";
  return `${Math.round(num).toLocaleString("ru-RU")} so'm`;
}

export function formatUsd(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "$0.00";
  const num = Number(value);
  if (Number.isNaN(num)) return "$0.00";
  return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function roundTo1000(amount: number): number {
  return Math.round(amount / 1000) * 1000;
}

export function convertUsdToUzs(usd: number | string, shopRate: number): number {
  const val = Number(usd) * shopRate;
  return roundTo1000(val);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

