import React from "react";

type ButtonVariant = "primary" | "accent" | "secondary" | "danger";
type ButtonSize = "sm" | "md";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-[var(--accent-blue)] text-white hover:bg-[var(--accent-blue-hover)]",
  accent: "bg-[var(--accent-1c)] text-white hover:bg-[var(--accent-1c-hover)]",
  secondary:
    "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
  danger: "bg-[var(--color-error)] text-white hover:bg-red-700",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-2.5 py-1 text-xs",
  md: "px-3.5 py-1.5 text-xs",
};

export const Button: React.FC<ButtonProps> = ({
  variant = "secondary",
  size = "md",
  type = "button",
  className = "",
  ...props
}) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] font-semibold transition-colors disabled:opacity-60 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
    {...props}
  />
);

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-slate-100 text-slate-800",
  danger: "bg-red-50 text-red-700",
  info: "bg-blue-50 text-[var(--accent-blue)]",
};

export const Badge: React.FC<{
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}> = ({ tone = "neutral", className = "", children }) => (
  <span
    className={`inline-flex items-center rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[10px] font-semibold ${BADGE_TONES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const Card: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className = "", children }) => (
  <div
    className={`rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-card)] ${className}`}
  >
    {children}
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, className = "" }) => (
  <div className={`flex flex-col items-center justify-center py-8 text-center ${className}`}>
    {icon && <div className="mb-2 text-slate-400">{icon}</div>}
    <p className="text-xs font-medium text-[var(--text-secondary)]">{title}</p>
    {description && <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{description}</p>}
    {action && <div className="mt-3">{action}</div>}
  </div>
);

export const QueryErrorBanner: React.FC<{
  message?: string;
  onRetry?: () => void;
}> = ({ message = "Ma'lumotlarni yuklashda xatolik yuz berdi.", onRetry }) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
  >
    <span>{message}</span>
    {onRetry && (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Qayta urinish
      </Button>
    )}
  </div>
);
