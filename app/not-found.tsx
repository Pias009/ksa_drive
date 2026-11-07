import { ButtonLink } from "@/components/ui";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <LogoMark size={64} />
      <h1 className="mt-6 text-2xl font-semibold">Wrong turn</h1>
      <p className="mt-1 text-muted">This page doesn&apos;t exist or you don&apos;t have access to it.</p>
      <ButtonLink href="/" className="mt-6">Back home</ButtonLink>
    </div>
  );
}
