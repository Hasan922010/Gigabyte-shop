import React from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { useToastStore } from "../../store/useToastStore";

export const ToastContainer: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-[60] flex flex-col gap-2 print:hidden md:inset-x-auto md:right-3 md:top-14 md:w-80"
    >
      {toasts.map((t) => {
        const styles =
          t.kind === "success"
            ? "border-emerald-300 bg-emerald-50 text-emerald-900"
            : t.kind === "error"
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-blue-300 bg-blue-50 text-blue-900";
        const Icon =
          t.kind === "success" ? CheckCircle2 : t.kind === "error" ? AlertCircle : Info;

        return (
          <div
            key={t.id}
            role="status"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs shadow-lg md:rounded md:px-3 md:py-2 md:shadow-md ${styles}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 font-medium">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Xabarni yopish"
              className="rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

