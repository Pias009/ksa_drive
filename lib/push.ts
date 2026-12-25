import "server-only";
import { SignJWT, importPKCS8 } from "jose";
import { after } from "next/server";
import { db } from "@/lib/db";
import { pushMessage } from "@/lib/voice";

// Push messages to the app through Firebase Cloud Messaging, so updates arrive (and are spoken) with the app closed.
// Needs FIREBASE_SERVICE_ACCOUNT; without it nothing is sent and the app shows updates only while it is open.

type Push = { userId: string; type: string; title: string; body: string; url?: string | null };
type Account = { project_id: string; client_email: string; private_key: string };

let account: Account | null | undefined;
function serviceAccount() {
  if (account !== undefined) return account;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  account = null;
  if (raw) {
    try {
      const a = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as Account;
      if (a.project_id && a.client_email && a.private_key) account = a;
    } catch {}
    if (!account) console.error("push: FIREBASE_SERVICE_ACCOUNT isn't a Firebase service account key");
  }
  return account;
}

let access: { token: string; until: number } | null = null;
async function accessToken(a: Account) {
  if (access && access.until > Date.now()) return access.token;
  const url = "https://oauth2.googleapis.com/token";
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(a.client_email)
    .setAudience(url)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await importPKCS8(a.private_key, "RS256"));
  const res = await fetch(url, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!res.ok) throw new Error(`Google sign-in failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const d = (await res.json()) as { access_token: string; expires_in: number };
  access = { token: d.access_token, until: Date.now() + (d.expires_in - 300) * 1000 };
  return access.token;
}

const AT_ONCE = 50;

async function send(list: Push[], a: Account) {
  const phones = await db.pushToken.findMany({ where: { userId: { in: [...new Set(list.map((n) => n.userId))] } } });
  if (!phones.length) return;
  const jobs = list.flatMap((n) => phones.filter((p) => p.userId === n.userId).map((p) => ({ n, token: p.token })));
  const auth = `Bearer ${await accessToken(a)}`;
  const gone: string[] = [];
  for (let i = 0; i < jobs.length; i += AT_ONCE) {
    await Promise.all(
      jobs.slice(i, i + AT_ONCE).map(async ({ n, token }) => {
        try {
          const res = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
            method: "POST",
            headers: { Authorization: auth, "Content-Type": "application/json" },
            body: JSON.stringify(pushMessage(token, n)),
            signal: AbortSignal.timeout(10_000),
          });
          if (res.status === 404) gone.push(token); // goti was removed from that phone
          else if (!res.ok) console.error("push: not sent", res.status, (await res.text()).slice(0, 200));
        } catch (e) {
          console.error("push: not sent", e);
        }
      }),
    );
  }
  if (gone.length) await db.pushToken.deleteMany({ where: { token: { in: gone } } });
}

/** Sends these updates to the phones of their users once the answer is out. Never throws: the bell has them anyway. */
export function push(list: Push[]) {
  const a = serviceAccount();
  // admin alerts live in the admin panel, not in the app
  const mine = list.filter((n) => !n.url?.startsWith("/admin") && !n.type.startsWith("DEV_ALERT"));
  if (!a || !mine.length) return;
  const job = () => send(mine, a).catch((e) => console.error("push: not sent", e));
  try {
    after(job);
  } catch {
    void job(); // outside a request (a script)
  }
}
