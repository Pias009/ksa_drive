import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requirePassenger } from "@/lib/auth";

const NAV = [
  { href: "/ride", label: "Home", icon: "car" },
  { href: "/ride/history", label: "Trips", icon: "receipt" },
  { href: "/ride/places", label: "Places", icon: "pin" },
  { href: "/profile", label: "Profile", icon: "user" },
];

export default async function PassengerLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePassenger();
  if (!user.phone) redirect("/onboarding"); // no city needed: customers book anywhere, Riyadh is the base
  return (
    <AppShell home="/ride" nav={NAV} user={{ id: user.id, name: user.name, photo: user.photo }}>
      {children}
    </AppShell>
  );
}
