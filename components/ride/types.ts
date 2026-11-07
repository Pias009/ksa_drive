import type { RideView } from "@/lib/ride-view";

export type Serialized<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Serialized<U>[]
    : T extends object
      ? { [K in keyof T]: Serialized<T[K]> }
      : T;

export type PassengerView = Serialized<Extract<RideView, { role: "passenger" }>>;
export type DriverView = Serialized<Extract<RideView, { role: "driver" }>>;
