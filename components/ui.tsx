import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "sand";

export function btn(variant: Variant = "primary", size: "sm" | "md" | "lg" = "md") {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap",
    size === "sm" && "h-10 px-3.5 text-sm sm:h-9 sm:px-3",
    size === "md" && "h-11 px-5 text-[15px]",
    size === "lg" && "h-14 px-6 text-base",
    variant === "primary" && "bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-900/10",
    variant === "secondary" && "bg-white text-brand-700 ring-1 ring-line hover:ring-brand-300 hover:bg-brand-50",
    variant === "ghost" && "text-brand-700 hover:bg-brand-50",
    variant === "danger" && "bg-rose-600 text-white hover:bg-rose-700",
    variant === "sand" && "bg-sand text-brand-800 hover:bg-[#dfcd9f]",
  );
}

export const inputCls =
  "w-full h-12 sm:h-11 rounded-xl border border-line bg-white px-3.5 text-base sm:text-[15px] text-ink placeholder:text-stone-400 outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100 disabled:bg-stone-50";

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  return <Link className={cn(btn(variant, size), className)} {...props} />;
}

export function Card({ className, children, ...rest }: ComponentProps<"div">) {
  return (
    <div className={cn("rounded-2xl bg-white ring-1 ring-line/80 shadow-[0_1px_2px_rgb(16_41_42/0.04)]", className)} {...rest}>
      {children}
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", className ?? "bg-brand-50 text-brand-700")}>
      {children}
    </span>
  );
}

export function Alert({ tone = "error", children }: { tone?: "error" | "success" | "info" | "warn"; children: ReactNode }) {
  const tones = {
    error: "bg-rose-50 text-rose-800 ring-rose-200",
    success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    info: "bg-brand-50 text-brand-800 ring-brand-100",
    warn: "bg-amber-50 text-amber-900 ring-amber-200",
  };
  return <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-xl px-4 py-3 text-sm ring-1", tones[tone])}>{children}</div>;
}

export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} width={size} height={size} className="rounded-full object-cover bg-brand-50 ring-2 ring-white" style={{ width: size, height: size }} />;
  }
  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700 ring-2 ring-white"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(name)}
    </span>
  );
}

export function Stars({ value, count }: { value: number; count?: number }) {
  if (!count) return <span className="text-xs text-muted">New</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      <span className="text-amber-500">★</span>
      <span className="font-medium text-ink">{value.toFixed(1)}</span>
      {count != null && <span>({count})</span>}
    </span>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-white/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 text-brand-400">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatusPill({ status, label, tone }: { status: string; label: string; tone: string }) {
  return <span data-status={status} className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>{label}</span>;
}
