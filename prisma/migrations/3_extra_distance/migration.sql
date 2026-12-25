-- Driving on after the drop-off: metres driven past it, charged at the trip's own price per metre.
ALTER TABLE "Ride" ADD COLUMN "dropReachedAt" TIMESTAMP(3),
ADD COLUMN "extraM" DOUBLE PRECISION,
ADD COLUMN "extraLat" DOUBLE PRECISION,
ADD COLUMN "extraLng" DOUBLE PRECISION,
ADD COLUMN "extraAt" TIMESTAMP(3),
ADD COLUMN "roadKm" DOUBLE PRECISION;
