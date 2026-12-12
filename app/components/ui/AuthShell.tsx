import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/app/components/ui/Logo";

const FEATURES = [
  "Maintenance dues, invoices and receipts in one place",
  "A resident assistant that answers in plain language",
  "Clear records for every payment and request",
];

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="h-dvh overflow-hidden bg-background lg:grid lg:grid-cols-[1.02fr_1fr]">
      <section className="relative hidden h-full overflow-hidden bg-[#101713] p-10 text-[#f3f7f4] lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute inset-0 bg-app-grid text-white/[0.055]" />
        <div className="pointer-events-none absolute -right-32 top-1/4 h-96 w-96 rounded-full bg-primary/15 blur-3xl" />

        <Link href="/" className="relative flex items-center gap-2.5">
          <Logo size="lg" className="text-[#79c9a6]" variant="dark" />
          <span className="text-base font-semibold tracking-tight">
            Society<span className="text-[#79c9a6]">AI</span>
          </span>
        </Link>

        <div className="relative max-w-lg">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#79c9a6]">
            Resident portal
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-[-0.04em] text-balance xl:text-5xl">
            A calmer way to manage your society.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-[#aebbb3]">
            One clear workspace for maintenance, payments, receipts, and everyday
            questions about your residency.
          </p>

          <ul className="mt-8 space-y-3.5">
            {FEATURES.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-3 text-sm text-[#d7e0da]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#79c9a6]" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-[#7f8e85]">
          Palm Grove Co-operative Housing Society
        </p>
      </section>

      <section className="flex h-full min-h-0 flex-col justify-start overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-8 sm:px-10 sm:py-10 lg:justify-center lg:px-14">
        <div className="mx-auto w-full max-w-[420px] pb-2">
          <Link
            href="/"
            className="mb-10 inline-flex items-center gap-2.5 lg:hidden"
          >
            <Logo size="md" />
            <span className="text-sm font-semibold tracking-tight text-foreground">
              Society<span className="text-primary">AI</span>
            </span>
          </Link>

          {children}
        </div>
      </section>
    </main>
  );
}
