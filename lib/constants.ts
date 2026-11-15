export const BRAND = {
  name: "goti",
  tagline: "Ride together across the Kingdom",
  supportEmail: "info@goti.site",
  supportPhone: "+966 9200 00000",
};

export const DOC_TYPES = [
  { type: "PHOTO", label: "Your photo", hint: "Clear face photo, no sunglasses", required: true },
  { type: "NID_FRONT", label: "National ID / Iqama (front)", hint: "All text must be readable", required: true },
  { type: "NID_BACK", label: "National ID / Iqama (back)", hint: "", required: true },
  { type: "LICENSE_FRONT", label: "Driving licence (front)", hint: "Must be valid", required: true },
  { type: "LICENSE_BACK", label: "Driving licence (back)", hint: "", required: true },
  { type: "REGISTRATION", label: "Vehicle registration (Istimara)", hint: "", required: true },
  { type: "CAR_FRONT", label: "Car photo: front", hint: "Number plate must be visible", required: true },
  { type: "CAR_SIDE", label: "Car photo: side", hint: "", required: true },
  { type: "CAR_INTERIOR", label: "Car photo: interior", hint: "Seats clean and visible", required: true },
  { type: "INSURANCE", label: "Insurance certificate", hint: "Optional but recommended", required: false },
] as const;

export type DocTypeKey = (typeof DOC_TYPES)[number]["type"];

export const DOC_LABEL: Record<string, string> = Object.fromEntries(
  DOC_TYPES.map((d) => [d.type, d.label]),
);

export const RIDE_STATUS_LABEL: Record<string, string> = {
  OPEN: "Waiting for chauffeur assignment",
  ASSIGNED: "Chauffeur assigned · confirming",
  ACCEPTED: "Chauffeur confirmed",
  DRIVER_ARRIVED: "Chauffeur arrived",
  STARTED: "On trip",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

export const RIDE_STATUS_TONE: Record<string, string> = {
  OPEN: "bg-amber-100 text-amber-800",
  ASSIGNED: "bg-violet-100 text-violet-800",
  ACCEPTED: "bg-sky-100 text-sky-800",
  DRIVER_ARRIVED: "bg-indigo-100 text-indigo-800",
  STARTED: "bg-teal-100 text-teal-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  CANCELLED: "bg-rose-100 text-rose-800",
  EXPIRED: "bg-stone-200 text-stone-700",
};

export const BREAK_OPTIONS = [0, 10, 15, 30, 60];

/** "Arriving by" options on a booking, so the driver knows where and when to meet the passenger. */
export const ARRIVAL_MODES = [
  { key: "FLIGHT", label: "Flight", icon: "plane", refLabel: "Flight number", refHint: "e.g. SV 1022", infoHint: "Terminal / gate, e.g. T1 Gate 4", bufferMin: 30 },
  { key: "TRAIN", label: "Train", icon: "train", refLabel: "Train number", refHint: "e.g. HHR 35", infoHint: "Station / platform", bufferMin: 10 },
  { key: "BUS", label: "Bus", icon: "bus", refLabel: "Bus / company", refHint: "e.g. SAPTCO 412", infoHint: "Bus station / bay", bufferMin: 10 },
  { key: "BOAT", label: "Boat", icon: "boat", refLabel: "Ferry / boat", refHint: "e.g. Farasan ferry", infoHint: "Port / gate", bufferMin: 20 },
] as const;
export type ArrivalMode = (typeof ARRIVAL_MODES)[number]["key"];
export const arrivalMode = (k: string | null | undefined) => ARRIVAL_MODES.find((m) => m.key === k) ?? null;

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const PLACE_KINDS = [
  "district",
  "landmark",
  "airport",
  "mall",
  "hospital",
  "university",
  "station",
  "custom",
];

export const REPORT_CATEGORIES = [
  "Safety concern",
  "Chauffeur behaviour",
  "Passenger behaviour",
  "Fare dispute",
  "Car condition",
  "Lost item",
  "Other",
];

export const ACTIVE_RIDE_STATUSES = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] as const;

/** Quick pickup options for Riyadh district-to-district trips (minutes from now). */
export const RIYADH_QUICK_MINUTES = [120, 180, 240]; // "in 2 / 3 / 4 hours" (only those ≥ the minimum)

/** Languages a chauffeur can say they speak at sign-up. */
export const DRIVER_LANGUAGES = ["Arabic", "English", "Urdu", "Hindi", "Bengali", "Filipino", "Indonesian", "Other"] as const;

/** Driving-experience choices at chauffeur sign-up (value = lower bound in years). */
export const DRIVER_EXPERIENCE = [
  { value: 1, label: "1 year" },
  { value: 2, label: "2 years" },
  { value: 3, label: "3–5 years" },
  { value: 6, label: "6–10 years" },
  { value: 11, label: "More than 10 years" },
] as const;

/** Short label for the special trip types ("Riyadh district trip", "Hourly · 4 h"); null for a normal trip. */
/** Size of a trip for lists and cards. Hourly bookings are a fixed price for the hours: no km, stops or traffic. */
export function tripSize(r: { tripType: string; km: number; minutes: number; breakMinutes?: number | null }, est = "min"): string {
  if (r.tripType === "HOURLY") return `${Math.round(r.minutes / 60)} h · fixed price`;
  return `${r.km} km · ${r.minutes} ${est}${r.breakMinutes ? ` · ${r.breakMinutes} min breaks` : ""}`;
}

export function tripLabel(tripType: string, minutes?: number | null): string | null {
  if (tripType === "RIYADH_DISTRICT") return "Inside Riyadh";
  if (tripType === "HOURLY") return `Hourly · ${Math.round((minutes ?? 0) / 60)} h`;
  return null;
}
