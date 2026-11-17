import Link from "next/link";
import { logout } from "@/lib/actions/auth";

/** On the public sign-up pages: an admin is viewing them while logged in, and signing up here replaces that session. */
export function AdminSessionNotice({ name }: { name: string }) {
  return (
    <div className="mx-auto mt-4 flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900 ring-1 ring-amber-200">
      <p>
        You&apos;re logged in as admin <b>{name}</b>. Creating an account here signs you out of the admin panel.
      </p>
      <div className="flex items-center gap-2">
        <Link href="/admin" className="rounded-lg bg-white px-2.5 py-1.5 font-medium shadow-sm ring-1 ring-line hover:bg-stone-50">
          Admin panel →
        </Link>
        <form action={logout}>
          <button className="rounded-lg bg-rose-50 px-2.5 py-1.5 font-medium text-rose-700 hover:bg-rose-100">Log out</button>
        </form>
      </div>
    </div>
  );
}
