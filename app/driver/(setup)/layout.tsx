import Link from "next/link";
import { Logo } from "@/components/Logo";
import { logout } from "@/lib/actions/auth";
import { requireDriver } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function SetupLayout({ children }: LayoutProps<"/driver">) {
  const user = await requireDriver();
  if (!user.phone) redirect("/onboarding"); // chauffeurs have no city: they serve all of Saudi Arabia
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-5 pt-5">
        <Link href="/driver/onboarding"><Logo /></Link>
        <form action={logout}>
          <button className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-white">Log out</button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16 pt-6">{children}</main>
    </div>
  );
}
