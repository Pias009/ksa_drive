import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LocationShare } from "@/components/driver/LocationShare";
import { requireDriver } from "@/lib/auth";

const NAV = [
  { href: "/driver", label: "Offers", icon: "list" },
  { href: "/driver/history", label: "Rides", icon: "car" },
  { href: "/driver/profile", label: "You", icon: "user" },
];

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const user = await requireDriver();
  if (!user.phone) redirect("/onboarding"); // chauffeurs have no city: they serve all of Saudi Arabia
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
    const v = user.driver?.verification ?? "DRAFT";
    if (v === "DRAFT") redirect("/driver/onboarding");
    if (v !== "APPROVED") redirect("/driver/pending");
  }
  const a = user.driver?.availability;
  return (
    <AppShell
      home="/driver"
      nav={NAV}
      user={{ id: user.id, name: user.name, photo: user.photo }}
      badge={
        <span className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold md:inline-flex ${a === "ONLINE" ? "bg-emerald-100 text-emerald-800" : a === "ON_TRIP" ? "bg-sky-100 text-sky-800" : "bg-stone-200 text-stone-600"}`}>
          <span className={`size-1.5 rounded-full ${a === "ONLINE" ? "bg-emerald-500" : a === "ON_TRIP" ? "bg-sky-500" : "bg-stone-400"}`} />
          {a === "ONLINE" ? "Active" : a === "ON_TRIP" ? "On trip" : "Offline"}
        </span>
      }
    >
      {(a === "ONLINE" || a === "ON_TRIP") && <LocationShare />}
      {children}
    </AppShell>
  );
}
