-- AlterTable: optional "arriving by flight / train / bus / boat" details on a booking
ALTER TABLE "Ride" ADD COLUMN "arrivalMode" TEXT;
ALTER TABLE "Ride" ADD COLUMN "arrivalRef" TEXT;
ALTER TABLE "Ride" ADD COLUMN "arrivalAt" DATETIME;
ALTER TABLE "Ride" ADD COLUMN "arrivalInfo" TEXT;
