import { notFound } from "next/navigation";
import { PassengerRide } from "@/components/passenger/PassengerRide";
import { requirePassenger } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Your ride" };

export default async function RideDetail({ params }: PageProps<"/ride/[id]">) {
  const user = await requirePassenger();
  const { id } = await params;
  const ride = await db.ride.findFirst({ where: { id, passengerId: user.id }, select: { id: true } });
  if (!ride) notFound();
  return <PassengerRide id={id} />;
}
