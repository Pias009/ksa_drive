import { BookingFlow } from "@/components/passenger/BookingFlow";
import { loadBookingPage } from "@/lib/booking-page";

export const metadata = { title: "Hourly chauffeur" };

/** Hourly chauffeur: a car and chauffeur for a number of hours from one pickup place. */
export default async function HourlyBookPage({ searchParams }: PageProps<"/ride/book/hourly">) {
  const { cfg, init } = await loadBookingPage(await searchParams, "HOURLY");
  return <BookingFlow cfg={cfg} init={init} />;
}
