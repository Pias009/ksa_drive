export const BRAND = {
  name: "On the go",
  tagline: "Ride together across the Kingdom",
  supportEmail: "support@onthego.sa",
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
  OPEN: "Waiting for driver assignment",
  ASSIGNED: "Driver assigned · confirming",
  ACCEPTED: "Driver confirmed",
  DRIVER_ARRIVED: "Driver arrived",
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
  "Driver behaviour",
  "Passenger behaviour",
  "Fare dispute",
  "Car condition",
  "Lost item",
  "Other",
];

export const ACTIVE_RIDE_STATUSES = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] as const;

/** Quick pickup options for Riyadh district-to-district trips (minutes from now). */
export const RIYADH_QUICK_MINUTES = [10, 20, 30];
