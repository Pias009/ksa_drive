-- Live car on the trip page: speed and direction of the latest position, and which stops the car has passed.
ALTER TABLE "DriverProfile" ADD COLUMN "speedKmh" DOUBLE PRECISION,
ADD COLUMN "heading" DOUBLE PRECISION;

ALTER TABLE "RideStop" ADD COLUMN "reachedAt" TIMESTAMP(3);
