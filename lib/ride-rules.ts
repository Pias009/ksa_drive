import "server-only";
import { db } from "@/lib/db";

/** The last completed ride the passenger hasn't rated yet (rating is required before booking again). */
export async function unratedRide(passengerId: string) {
  return db.ride.findFirst({
    where: { passengerId, status: "COMPLETED", driverId: { not: null }, ratings: { none: { fromUserId: passengerId } } },
    orderBy: { completedAt: "desc" },
    include: { driver: true, stops: { include: { place: true }, orderBy: { order: "asc" } } },
  });
}
