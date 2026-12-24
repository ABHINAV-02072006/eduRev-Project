import type { ReactNode } from "react";
import Link from "next/link";
import { LogoMark } from "@/components/ui/logo";

/**
 * The public trust pages (/verify, /feedback): no sign-in, no workspace shell, always light. The same brand line and
 * logo as the app, so a recruiter or client knows where they are. Doc: docs/modules/trust.md
 */
export function PublicFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F7F6] text-[#30343B]">
      <div className="h-[3px] w-full bg-[#F2A65A]" />
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <Link className="flex items-center gap-2.5" href="/verify">
          <LogoMark size={34} />
          <span className="leading-tight">
            <span className="block text-sm font-extrabold tracking-wide">REVALANCHE</span>
            <span className="block text-[11px] font-semibold text-[#666D7A]">Verified student work</span>
          </span>
        </Link>
        <Link className="text-xs font-bold text-[#3978B8] hover:underline" href="/login">
          Sign in
        </Link>
      </header>
      <main className={`mx-auto w-full flex-1 px-5 pb-12 ${wide ? "max-w-5xl" : "max-w-xl"}`}>{children}</main>
      <footer className="px-5 pb-8 text-center text-[11px] text-[#8C93A0]">
        Records come straight from the institution&apos;s database. No earnings, grades or contact details are ever shown here.
      </footer>
    </div>
  );
}
