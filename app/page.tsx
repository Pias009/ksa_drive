import fs from "node:fs";
import path from "node:path";
import { IntroGate } from "@/components/IntroGate";
import { Welcome } from "@/components/Welcome";
import { redirectIfLoggedIn } from "@/lib/auth";

export default async function Home() {
  await redirectIfLoggedIn();
  // Drop a real video at public/intro.mp4 to replace the animated intro.
  const hasVideo = fs.existsSync(path.join(process.cwd(), "public", "intro.mp4"));
  return (
    <IntroGate videoSrc={hasVideo ? "/intro.mp4" : null}>
      <Welcome />
    </IntroGate>
  );
}
