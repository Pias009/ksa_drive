-- CreateTable
CREATE TABLE "ServiceZone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cityId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" REAL NOT NULL,
    "lng" REAL NOT NULL,
    "radiusKm" REAL NOT NULL DEFAULT 25,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServiceZone_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CategoryFare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cityId" TEXT,
    "categoryId" TEXT NOT NULL,
    "minFare" REAL NOT NULL DEFAULT 15,
    "base" REAL NOT NULL DEFAULT 10,
    "perKm" REAL NOT NULL DEFAULT 1.8,
    "waitPerMin" REAL NOT NULL DEFAULT 0.5,
    "trafficPerMin" REAL NOT NULL DEFAULT 0.5,
    CONSTRAINT "CategoryFare_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CategoryFare_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CarCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IntercityFare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "base" REAL NOT NULL DEFAULT 30,
    "minFare" REAL NOT NULL DEFAULT 100,
    "waitPerMin" REAL NOT NULL DEFAULT 0.5,
    "tiers" TEXT NOT NULL DEFAULT '[{"upToKm":100,"perKm":1.8},{"upToKm":300,"perKm":1.5},{"upToKm":null,"perKm":1.2}]'
);

-- CreateIndex
CREATE INDEX "ServiceZone_cityId_idx" ON "ServiceZone"("cityId");

-- CreateIndex
CREATE INDEX "CategoryFare_cityId_categoryId_idx" ON "CategoryFare"("cityId", "categoryId");

