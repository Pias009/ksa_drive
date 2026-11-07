/*
  Warnings:

  - You are about to drop the `Bid` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `RideDispatch` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropIndex
DROP INDEX "Bid_rideId_driverId_key";

-- DropIndex
DROP INDEX "RideDispatch_rideId_driverId_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Bid";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "RideDispatch";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rideId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "matchType" TEXT,
    "distanceKm" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" DATETIME,
    CONSTRAINT "Assignment_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Assignment_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Ride" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "passengerId" TEXT NOT NULL,
    "driverId" TEXT,
    "cityId" TEXT NOT NULL,
    "km" REAL NOT NULL,
    "minutes" INTEGER NOT NULL,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "fareBreakdown" TEXT NOT NULL DEFAULT '{}',
    "recommendedFare" REAL NOT NULL,
    "minFare" REAL NOT NULL,
    "maxFare" REAL NOT NULL,
    "offeredFare" REAL NOT NULL,
    "finalFare" REAL,
    "vat" REAL NOT NULL DEFAULT 0,
    "commission" REAL NOT NULL DEFAULT 0,
    "seats" INTEGER NOT NULL DEFAULT 1,
    "categoryId" TEXT,
    "acRequired" BOOLEAN NOT NULL DEFAULT false,
    "services" TEXT NOT NULL DEFAULT '[]',
    "womenOnly" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "tripType" TEXT NOT NULL DEFAULT 'STANDARD',
    "scheduledAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "pickupPlaceId" TEXT,
    "pickupNote" TEXT,
    "pickupLat" REAL,
    "pickupLng" REAL,
    "code" TEXT,
    "codeAttempts" INTEGER NOT NULL DEFAULT 0,
    "codeSentAt" DATETIME,
    "cancelReason" TEXT,
    "cancelledBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "assignedAt" DATETIME,
    "acceptedAt" DATETIME,
    "arrivedAt" DATETIME,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "cancelledAt" DATETIME,
    CONSTRAINT "Ride_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ride_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Ride_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ride_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CarCategory" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Ride_pickupPlaceId_fkey" FOREIGN KEY ("pickupPlaceId") REFERENCES "Place" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Ride" ("acRequired", "acceptedAt", "arrivedAt", "breakMinutes", "cancelReason", "cancelledAt", "cancelledBy", "categoryId", "cityId", "code", "codeAttempts", "codeSentAt", "commission", "completedAt", "createdAt", "driverId", "expiresAt", "fareBreakdown", "finalFare", "id", "km", "maxFare", "minFare", "minutes", "note", "offeredFare", "passengerId", "pickupLat", "pickupLng", "pickupNote", "pickupPlaceId", "recommendedFare", "scheduledAt", "seats", "services", "startedAt", "status", "vat", "womenOnly") SELECT "acRequired", "acceptedAt", "arrivedAt", "breakMinutes", "cancelReason", "cancelledAt", "cancelledBy", "categoryId", "cityId", "code", "codeAttempts", "codeSentAt", "commission", "completedAt", "createdAt", "driverId", "expiresAt", "fareBreakdown", "finalFare", "id", "km", "maxFare", "minFare", "minutes", "note", "offeredFare", "passengerId", "pickupLat", "pickupLng", "pickupNote", "pickupPlaceId", "recommendedFare", "scheduledAt", "seats", "services", "startedAt", "status", "vat", "womenOnly" FROM "Ride";
DROP TABLE "Ride";
ALTER TABLE "new_Ride" RENAME TO "Ride";
CREATE INDEX "Ride_status_cityId_idx" ON "Ride"("status", "cityId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Assignment_driverId_status_idx" ON "Assignment"("driverId", "status");
