import { BookingFlow } from "@/components/passenger/BookingFlow";
import { loadBookingPage } from "@/lib/booking-page";

export const metadata = { title: "Riyadh district ride" };

/** Riyadh district to district: district names only, bookable from a few minutes ahead. */
export default async function DistrictBookPage({ searchParams }: PageProps<"/ride/book/district">) {
  const { cfg, init } = await loadBookingPage(await searchParams, "RIYADH_DISTRICT");
  return <BookingFlow cfg={cfg} init={init} />;
}
