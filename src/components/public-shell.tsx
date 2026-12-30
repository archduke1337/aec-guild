import Link from "next/link";
import Image from "next/image";
import { buttonVariants } from "@heroui/styles";
import type { ReactNode } from "react";
import { InstallControl } from "./install-control";

const navigation = [
  { href: "/employers", label: "Employers" },
  { href: "/professionals", label: "Professionals" },
  { href: "/specialisms", label: "Specialisms" },
  { href: "/jobs", label: "Jobs" },
];

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5 text-guild-ink" aria-label="AEC Guild home">
      <Image src="/brand/mark.webp" alt="" width={42} height={42} className="rounded-md"/>
      <span className="brand-serif text-xl font-semibold tracking-[0.04em]">AEC Guild</span>
    </Link>
  );
}

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <header className="border-b border-guild-line bg-guild-paper">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 md:px-10">
          <Wordmark />
          <nav aria-label="Main navigation" className="order-3 flex w-full flex-wrap gap-x-6 gap-y-2 text-sm text-guild-muted md:order-none md:w-auto">
            {navigation.map((item) => <Link key={item.href} href={item.href} prefetch={item.href==="/jobs"?false:undefined} className="py-1 transition hover:text-guild-ink hover:underline">{item.label}</Link>)}
          </nav>
          <Link href="/portal" className="text-sm font-semibold underline">Sign in</Link>
          <Link href="/employers/hire" className={buttonVariants({ variant: "primary", size: "md" }) + " shrink-0 rounded-md bg-guild-primary text-white"}>Hire talent</Link>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="border-t border-guild-line bg-guild-subtle">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 px-5 py-10 md:flex-row md:px-10">
          <div className="max-w-sm">
            <Wordmark />
            <p className="mt-3 text-sm text-guild-muted">Specialist recruitment for the built environment.</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-start gap-x-6 gap-y-3 text-sm text-guild-muted">
            <Link href="/about">About</Link>
            <Link href="/how-it-works">How it works</Link>
            <Link href="/verification">Verification</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/portal/candidate/login">Candidate sign in</Link>
            <Link href="/portal/employer/login">Employer sign in</Link>
            <Link href="/workspace/login">Admin & staff</Link>
            <InstallControl />
          </nav>
        </div>
      </footer>
    </>
  );
}

export function CTA({ href, children, secondary = false }: { href: string; children: ReactNode; secondary?: boolean }) {
  return (
    <Link href={href} className={buttonVariants({ variant: secondary ? "secondary" : "primary", size: "lg" }) + (secondary ? " rounded-md border border-guild-control bg-transparent text-guild-ink" : " rounded-md bg-guild-primary text-white")}>{children}</Link>
  );
}

export function PageIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-7xl px-5 pt-14 pb-12 md:px-10 md:pt-20">
      <h1 className="max-w-4xl brand-serif text-4xl leading-tight font-normal tracking-[-0.035em] md:text-6xl">{title}</h1>
      <div className="mt-6 max-w-2xl text-lg leading-relaxed text-guild-muted">{children}</div>
    </section>
  );
}
