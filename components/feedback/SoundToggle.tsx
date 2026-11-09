"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { onSoundChange, setSoundEnabled, soundEnabled } from "@/components/feedback/sound";

/** Header button: turns alert sounds + vibration on/off for this device. */
export function SoundToggle() {
  const on = useSyncExternalStore(onSoundChange, soundEnabled, () => true);
  return (
    <button
      type="button"
      onClick={() => setSoundEnabled(!on)}
      aria-pressed={on}
      aria-label={on ? "Mute alert sounds" : "Turn alert sounds on"}
      title={on ? "Sounds on" : "Sounds off"}
      className="flex size-11 items-center justify-center rounded-full text-brand-700 transition hover:bg-brand-50 active:scale-95"
    >
      <Icon name={on ? "volume" : "volumeOff"} size={20} />
    </button>
  );
}
