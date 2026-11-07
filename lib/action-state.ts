export type ActionState = { error?: string; ok?: string; data?: Record<string, unknown> } | null;

/** Wrap a server action body: converts thrown errors into { error }. */
export async function safe(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { ok: "Saved." };
  } catch (e) {
    // Let Next.js redirect()/notFound() propagate
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    const msg = e instanceof Error ? e.message : "Something went wrong.";
    if (process.env.NODE_ENV !== "production") console.error(e);
    return { error: msg.includes("Unique constraint") ? "That value is already in use." : msg };
  }
}
