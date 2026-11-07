import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requirePassenger } from "@/lib/auth";

const NAV = [
  { href: "/ride", label: "Ride", icon: "🚗" },
  { href: "/ride/history", label: "Trips", icon: "🧾" },
  { href: "/ride/places", label: "Places", icon: "📍" },
  { href: "/profile", label: "Profile", icon: "👤" },
];

export default async function PassengerLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePassenger();
  if (!user.phone || !user.cityId) redirect("/onboarding");
  return (
    <AppShell home="/ride" nav={NAV} user={{ name: user.name, photo: user.photo }}>
      {children}
    </AppShell>
  );
}
