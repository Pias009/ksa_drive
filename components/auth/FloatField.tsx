import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { cn } from "@/lib/utils";

const box =
  "peer h-14 w-full rounded-2xl border border-line bg-white/90 pt-4 text-[15px] text-ink outline-none transition-[border-color,box-shadow,background-color] focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100";
const floated = "top-3.5 text-xs font-medium";

/**
 * Input with its label inside the box: the label sits in the middle until the field is focused or filled, then floats
 * up. The label stays a real <label> (screen readers, autofill), it just takes no extra room.
 * `leadSelect`: a <select> laid invisibly over the `lead` chip, so tapping the chip opens the list.
 */
export function FloatField({
  name,
  label,
  icon,
  lead,
  leadSelect,
  trailing,
  className,
  ...input
}: { name: string; label: string; icon?: IconName; lead?: ReactNode; leadSelect?: ReactNode; trailing?: ReactNode } & Omit<ComponentProps<"input">, "name" | "placeholder">) {
  const id = `f-${name}`;
  const pad = leadSelect ? "pl-[5.5rem]" : lead ? "pl-[4.75rem]" : icon ? "pl-11" : "pl-4";
  return (
    <div className={cn("relative", className)}>
      <input id={id} name={name} placeholder=" " className={cn(box, pad, trailing ? "pr-12" : "pr-4")} {...input} />
      {lead ? (
        <span className="pointer-events-none absolute inset-y-2 left-2 flex items-center rounded-xl bg-brand-50 px-2.5 text-sm font-semibold text-brand-700 transition-colors peer-focus:bg-brand-100 has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-brand-400">
          {lead}
          {leadSelect && <Icon name="chevronDown" size={14} className="ml-0.5" />}
          {leadSelect}
        </span>
      ) : (
        icon && (
          <Icon name={icon} size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted transition-colors peer-focus:text-brand-600" />
        )
      )}
      <label
        htmlFor={id}
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-[15px] text-muted transition-all duration-200",
          leadSelect ? "left-[5.5rem]" : lead ? "left-[4.75rem]" : icon ? "left-11" : "left-4",
          "peer-focus:top-3.5 peer-focus:text-xs peer-focus:font-medium peer-focus:text-brand-700",
          "peer-[:not(:placeholder-shown)]:top-3.5 peer-[:not(:placeholder-shown)]:text-xs peer-[:not(:placeholder-shown)]:font-medium",
        )}
      >
        {label}
      </label>
      {trailing && <span className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</span>}
    </div>
  );
}

/** Select with the same floating label (always floated: a select always shows a value). */
export function FloatSelect({ name, label, icon, children, className, ...select }: { name: string; label: string; icon?: IconName } & Omit<ComponentProps<"select">, "name">) {
  const id = `f-${name}`;
  return (
    <div className={cn("relative", className)}>
      <select id={id} name={name} className={cn(box, "appearance-none pr-10 invalid:text-muted", icon ? "pl-11" : "pl-4")} {...select}>
        {children}
      </select>
      {icon && <Icon name={icon} size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted transition-colors peer-focus:text-brand-600" />}
      <label htmlFor={id} className={cn("pointer-events-none absolute -translate-y-1/2 text-muted peer-focus:text-brand-700", floated, icon ? "left-11" : "left-4")}>
        {label}
      </label>
      <Icon name="chevronDown" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted" />
    </div>
  );
}
