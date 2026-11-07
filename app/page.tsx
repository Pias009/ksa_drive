import fs from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { IntroGate } from "@/components/IntroGate";
import { Welcome } from "@/components/Welcome";
import { getUser } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

export default async function Home() {
  const user = await getUser();
  if (user) redirect(homeFor(user.role as Role));
  // Drop a real video at public/intro.mp4 to replace the animated intro.
  const hasVideo = fs.existsSync(path.join(process.cwd(), "public", "intro.mp4"));
  return (
    <IntroGate videoSrc={hasVideo ? "/intro.mp4" : null}>
      <Welcome />
    </IntroGate>
  );
}
