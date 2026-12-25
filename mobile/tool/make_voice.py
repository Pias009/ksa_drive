"""Makes the spoken alerts: a chime from assets/sounds, then the line below.

    pip install piper-tts numpy      (and ffmpeg on the PATH)
    python tool/make_voice.py en_US-ljspeech-high.onnx

The voice is Piper's en_US-ljspeech-high (made from the public domain LJ Speech recordings):
https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/high

Every clip is written twice: assets/sounds/voice/ (played while the app is open) and android res/raw/ (played by the
phone itself when the app is closed). The file name is the notification type in lower case. Android fixes a channel's
sound when the channel is first made, so after changing a line also raise `voiceVersion` in lib/core/alerts.dart and
VOICE_VERSION in the website's lib/voice.ts.
"""
import subprocess, sys, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from piper_tts import PiperVoice, SynthesisConfig

RATE = 44100

LINES = {
    # chauffeur
    "new_offer": ("ride", "New trip arrived."),
    "new_assignment": ("ride", "New trip arrived. It is assigned to you."),
    "assignment_expired": ("error", "You did not answer in time. The trip went back to the team."),
    "assignment_removed": ("error", "A trip was removed from your list."),
    "pickup_shared": ("notify", "The passenger shared their pickup spot."),
    "passenger_done": ("notify", "The passenger says the trip is finished."),
    "extension_request": ("notify", "The passenger wants to extend the trip."),
    "passenger_cancelled": ("error", "The passenger cancelled the trip."),
    "driver_approved": ("success", "Your account is approved."),
    "driver_rejected": ("error", "Your documents need changes."),
    # passenger
    "driver_assigned": ("success", "A chauffeur has been assigned to your trip."),
    "ride_confirmed": ("success", "Your chauffeur is confirmed."),
    "driver_on_the_way": ("notify", "Your chauffeur is on the way."),
    "driver_arrived": ("arrived", "Your chauffeur has arrived."),
    "ride_started": ("success", "Your trip has started. Enjoy the ride."),
    "ride_completed": ("complete", "Your trip is complete. Please rate your chauffeur."),
    "driver_cancelled": ("error", "Your chauffeur cancelled. Please check the app."),
    "ride_expired": ("error", "Your booking has expired. Please book again."),
    "extension_accepted": ("success", "Your chauffeur accepted the extension."),
    "extension_declined": ("error", "Your chauffeur can not extend the trip."),
    "extra_distance": ("notify", "You are going past your drop off."),
    # both
    "booked_time_up": ("notify", "The booked time is up."),
    "fare_changed": ("notify", "The trip price has been updated."),
    "admin_cancelled": ("error", "Your trip was cancelled by support."),
    "message": ("notify", "You have a new message."),
}

app = Path(__file__).resolve().parent.parent
sounds = app / "assets/sounds"
out = [sounds / "voice", app / "android/app/src/main/res/raw"]
for d in out:
    d.mkdir(parents=True, exist_ok=True)



def trim(x):
    """Without the silence at both ends."""
    loud = np.flatnonzero(np.abs(x) > 0.01)
    return x[loud[0] : loud[-1] + 1] if len(loud) else x


def chime(name):
    with wave.open(str(sounds / f"{name}.wav")) as w:
        assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (RATE, 1, 2), name
        return trim(np.frombuffer(w.readframes(w.getnframes()), np.int16) / 32768)


def speech(text):
    parts = list(voice.synthesize(text, SynthesisConfig(length_scale=1.05, sentence_silence=0.25)))
    x = trim(np.concatenate([p.audio_int16_array for p in parts]) / 32768)
    n = int(len(x) * RATE / parts[0].sample_rate)
    x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
    # as loud as a phone needs in a car: the loudest peaks are rounded off
    return np.tanh(x * 0.22 / np.sqrt(np.mean(x**2))) * 0.95


def write(job):
    name, audio = job
    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
    cmd = ["ffmpeg", "-loglevel", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "64k", "-f", "mp3", "-"]
    data = subprocess.run(cmd, input=pcm, stdout=subprocess.PIPE, check=True).stdout
    (out[0] / f"{name}.mp3").write_bytes(data)
    (out[1] / f"voice_{name}.mp3").write_bytes(data)
    return f"{name}: {len(audio) / RATE:.1f} s, {len(data) // 1024} KB"


voice = PiperVoice.load(sys.argv[1])
gap, end = np.zeros(int(RATE * 0.12)), np.zeros(int(RATE * 0.15))
jobs = [(name, np.concatenate([chime(c), gap, speech(text), end])) for name, (c, text) in LINES.items()]
with ThreadPoolExecutor(4) as pool:
    print(*pool.map(write, jobs), sep="\n")
