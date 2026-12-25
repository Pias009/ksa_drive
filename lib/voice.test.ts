import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { VOICE_VERSION, pushMessage, voiceOf, voiceTypes } from "./voice";

const app = "mobile/lib/core/alerts.dart";

test("the app and the website know the same spoken alerts", () => {
  const dart = readFileSync(app, "utf8");
  const list = dart.slice(dart.indexOf("const voices = {"), dart.indexOf("};"));
  assert.deepEqual([...list.matchAll(/'([A-Z_]+)':/g)].map((m) => m[1]).sort(), [...voiceTypes].sort());
  assert.match(dart, new RegExp(`voiceVersion = ${VOICE_VERSION};`));
});

test("every spoken alert has its clip, in the app and for the phone", () => {
  const want = voiceTypes.map((t) => t.toLowerCase()).sort();
  const clips = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".mp3")).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(clips("mobile/assets/sounds/voice"), want);
  assert.deepEqual(clips("mobile/android/app/src/main/res/raw"), want.map((x) => `voice_${x}`));
});

test("a push message uses the voice of its type", () => {
  const { message } = pushMessage("t", { type: "DRIVER_ON_THE_WAY", title: "On the way", body: "", url: "/ride/1" });
  assert.equal(message.android.notification.channel_id, `voice_driver_on_the_way_${VOICE_VERSION}`);
  assert.equal(message.android.ttl, "600s");
  assert.equal(message.data.url, "/ride/1");
  assert.equal(voiceOf("BROADCAST"), "message");
});
