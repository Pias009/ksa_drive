import { Icon } from "@/components/icons";
import { BRAND } from "@/lib/constants";

/** The one way to reach the goti team: the contact email, large and tappable. */
export function ContactCard() {
  return (
    <div className="animate-fade-up flex flex-col items-center rounded-3xl bg-white px-6 py-12 text-center shadow-xl shadow-brand-900/5 ring-1 ring-line">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <Icon name="mail" size={30} />
      </span>
      <a
        href={`mailto:${BRAND.supportEmail}`}
        className="mt-6 break-all text-2xl font-semibold tracking-tight text-brand-700 underline-offset-4 hover:underline sm:text-3xl"
      >
        {BRAND.supportEmail}
      </a>
      <a
        href={`mailto:${BRAND.supportEmail}`}
        className="mt-6 inline-flex h-12 items-center gap-2 rounded-2xl bg-brand-600 px-6 font-semibold text-white shadow-md shadow-brand-900/15 transition hover:-translate-y-0.5 hover:bg-brand-700"
      >
        <Icon name="mail" size={18} /> Email us
      </a>
    </div>
  );
}
