-- AlterTable: customer's country (phone dial code) and extra chauffeur sign-up details
ALTER TABLE "User" ADD COLUMN "country" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN "idType" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN "birthDate" DATETIME;
ALTER TABLE "DriverProfile" ADD COLUMN "experienceYears" INTEGER;
ALTER TABLE "DriverProfile" ADD COLUMN "languages" TEXT NOT NULL DEFAULT '[]';
