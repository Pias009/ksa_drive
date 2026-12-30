// Spoken alerts of the app. A push message names the Android channel to use; the channel plays the clip with that voice,
// also when the app is closed. The app has the same list in mobile/lib/core/alerts.dart (checked by lib/voice.test.ts).

/** Raise together with voiceVersion in alerts.dart when a clip or the vibration changes: Android keeps both forever. */
export const VOICE_VERSION = 2;

const VOICES = new Set([
  "NEW_OFFER", "NEW_ASSIGNMENT", "ASSIGNMENT_EXPIRED", "ASSIGNMENT_REMOVED", "PICKUP_SHARED", "PASSENGER_DONE", "EXTENSION_REQUEST",
  "PASSENGER_CANCELLED", "DRIVER_APPROVED", "DRIVER_REJECTED",
  "DRIVER_ASSIGNED", "RIDE_CONFIRMED", "DRIVER_ON_THE_WAY", "DRIVER_ARRIVED", "RIDE_STARTED", "RIDE_COMPLETED", "DRIVER_CANCELLED",
  "RIDE_EXPIRED", "EXTENSION_ACCEPTED", "EXTENSION_DECLINED", "EXTRA_DISTANCE",
  "BOOKED_TIME_UP", "FARE_CHANGED", "ADMIN_CANCELLED", "MESSAGE",
]);
export const voiceTypes = [...VOICES];

/** The clip of a notification type; one without its own line says "You have a new message". */
export function voiceOf(type: string) {
  return (VOICES.has(type) ? type : "MESSAGE").toLowerCase();
}

/** About right now: pointless, or misleading, when the phone was unreachable for longer than this. */
const RIGHT_NOW = new Set(["NEW_OFFER", "NEW_ASSIGNMENT", "DRIVER_ON_THE_WAY", "DRIVER_ARRIVED", "EXTENSION_REQUEST", "BOOKED_TIME_UP", "EXTRA_DISTANCE"]);

/** The Firebase message (HTTP v1) for one phone. */
export function pushMessage(token: string, n: { type: string; title: string; body: string; url?: string | null }) {
  const voice = voiceOf(n.type);
  return {
    message: {
      token,
      notification: { title: n.title, body: n.body },
      data: { type: n.type, url: n.url ?? "" },
      android: {
        priority: "HIGH",
        ttl: RIGHT_NOW.has(n.type) ? "600s" : "86400s",
        notification: { channel_id: `voice_${voice}_${VOICE_VERSION}`, sound: `voice_${voice}`, notification_priority: "PRIORITY_MAX", visibility: "PUBLIC" },
      },
    },
  };
}
