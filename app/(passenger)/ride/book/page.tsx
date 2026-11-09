import { redirect } from "next/navigation";
import { BookingFlow, type BookingInit } from "@/components/passenger/BookingFlow";
import { requirePassenger } from "@/lib/auth";
import { getActiveRide, getBookingConfig, getDestinationInit, getRebookInit } from "@/lib/booking";
import { unratedRide } from "@/lib/ride-rules";

export const metadata = { title: "Book a ride" };

export default async function BookPage({ searchParams }: PageProps<"/ride/book">) {
  const user = await requirePassenger();
  const sp = await searchParams;

  // One ride at a time, and the last ride must be rated first.
  const [active, toRate] = await Promise.all([getActiveRide(user.id), unratedRide(user.id)]);
  if (active) redirect(`/ride/${active.id}`);
  if (toRate?.driver) redirect("/ride");

  let init: BookingInit | null = null;
  if (typeof sp.rebook === "string") init = await getRebookInit(user.id, sp.rebook);
  else if (typeof sp.to === "string") init = await getDestinationInit(sp.to);
  if (!init) init = { tripType: sp.type === "STANDARD" ? "STANDARD" : "RIYADH_DISTRICT" };

  const cfg = await getBookingConfig(user);
  return <BookingFlow cfg={cfg} init={init} />;
}
