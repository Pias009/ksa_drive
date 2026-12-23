-- Dev panel: why a chauffeur's phone can't send its position, how exact it is, and which app sent it.
ALTER TABLE "DriverProfile" ADD COLUMN "gpsProblem" TEXT,
ADD COLUMN "gpsProblemAt" TIMESTAMP(3),
ADD COLUMN "gpsAccuracy" DOUBLE PRECISION,
ADD COLUMN "gpsSource" TEXT;
