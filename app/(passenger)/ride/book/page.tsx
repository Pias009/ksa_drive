import { BookingFlow } from "@/components/passenger/BookingFlow";
import { loadBookingPage } from "@/lib/booking-page";

export const metadata = { title: "Book ahead" };

/** Book-ahead trips (any place, booked at least the minimum lead time ahead). */
export default async function BookPage({ searchParams }: PageProps<"/ride/book">) {
  const { cfg, init } = await loadBookingPage(await searchParams, "STANDARD");
  return <BookingFlow cfg={cfg} init={init} />;
}
