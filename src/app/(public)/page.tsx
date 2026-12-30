import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, MoveRight } from "lucide-react";
import { CTA } from "@/components/public-shell";
import { specialisms } from "@/config/specialisms";

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-7xl gap-10 px-5 pt-16 pb-14 md:grid-cols-[1.15fr_0.85fr] md:items-center md:px-10 md:pt-24 md:pb-24">
        <div>
          <h1 className="brand-serif max-w-4xl text-[clamp(2.8rem,6.4vw,5.8rem)] leading-[1.01] font-normal tracking-[-0.055em]">Building teams that build the world.</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-guild-muted md:text-xl">Specialist recruitment for architecture, engineering, construction and design.</p>
          <div className="mt-8 flex flex-wrap gap-3"><CTA href="/employers/hire">Find talent <MoveRight size={18} aria-hidden /></CTA><CTA href="/professionals/join" secondary>Join the network</CTA></div>
        </div>
        <aside className="overflow-hidden rounded-xl border border-guild-line bg-guild-rose shadow-sm">
          <Image src="/brand/logo.webp" alt="AEC Guild emblem with classical architectural columns, connecting talent and building tomorrow" width={768} height={768} priority className="block h-auto w-full"/>
          <div className="bg-guild-primary px-6 py-5 text-guild-ivory">
            <h2 className="brand-serif text-2xl font-normal">Find expertise aligned with your projects.</h2>
            <Link className="mt-3 flex items-center justify-between gap-3 text-sm font-medium text-white underline-offset-4 hover:underline" href="/how-it-works">Explore our recruitment approach <ArrowUpRight size={20} aria-hidden /></Link>
          </div>
        </aside>
      </section>
      <section className="border-y border-guild-line bg-white">
        <div className="mx-auto max-w-7xl px-5 py-14 md:px-10 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h2 className="max-w-2xl brand-serif text-3xl font-normal tracking-[-0.035em] md:text-5xl">Expertise across the built environment.</h2>
            <Link href="/specialisms" className="flex items-center gap-2 text-sm font-medium underline underline-offset-4">Explore specialisms <ArrowUpRight size={16} aria-hidden /></Link>
          </div>
          <div className="mt-8 grid gap-x-10 sm:grid-cols-2 md:grid-cols-3">
            {specialisms.slice(0, 6).map((s) => <Link className="group flex items-start justify-between gap-5 border-t border-guild-line py-5" href={`/specialisms/${s.slug}`} key={s.slug}><div><h3 className="text-lg font-medium">{s.name}</h3><p className="mt-2 text-sm leading-relaxed text-guild-muted">{s.description}</p></div><ArrowUpRight size={18} className="mt-1 shrink-0 transition group-hover:translate-x-1" aria-hidden /></Link>)}
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-9 px-5 py-14 md:grid-cols-2 md:px-10 md:py-20">
        <div><h2 className="brand-serif text-3xl font-normal tracking-[-0.035em] md:text-4xl">Hiring with clarity.</h2><p className="mt-4 text-base leading-relaxed text-guild-muted">Start with your requirements, go beyond a CV, and review the right professionals for your role. Candidate privacy and clear evidence are central to our approach.</p><div className="mt-6"><CTA href="/employers">For employers</CTA></div></div>
        <div><h2 className="brand-serif text-3xl font-normal tracking-[-0.035em] md:text-4xl">Your next chapter.</h2><p className="mt-4 text-base leading-relaxed text-guild-muted">Explore opportunities relevant to your discipline, software skills and project experience.</p><div className="mt-6"><CTA href="/jobs" secondary>Explore jobs</CTA></div></div>
      </section>
    </>
  );
}
