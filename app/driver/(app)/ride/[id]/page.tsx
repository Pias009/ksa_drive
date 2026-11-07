import { notFound } from "next/navigation";
import { DriverRide } from "@/components/driver/DriverRide";
import { requireDriver } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Active ride" };

export default async function DriverRidePage({ params }: PageProps<"/driver/ride/[id]">) {
  const user = await requireDriver();
  const { id } = await params;
  const ride = await db.ride.findFirst({
    where: { id, OR: [{ driverId: user.id }, { assignments: { some: { driverId: user.id } } }] },
    select: { id: true },
  });
  if (!ride) notFound();
  return <DriverRide id={id} />;
}
