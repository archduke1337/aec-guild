import Link from "next/link";
import { ArrowUpRight, MoveRight } from "lucide-react";
import { CTA } from "@/components/public-shell";
import { specialisms } from "@/config/specialisms";

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-7xl gap-10 px-5 pt-16 pb-14 md:grid-cols-[1.15fr_0.85fr] md:items-center md:px-10 md:pt-24 md:pb-24">
        <div>
          <h1 className="max-w-4xl text-[clamp(3rem,7vw,6.2rem)] leading-[0.98] font-semibold tracking-[-0.068em]">Building teams that build the world.</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#566560] md:text-xl">Specialist recruitment for architecture, engineering, construction and design.</p>
          <div className="mt-8 flex flex-wrap gap-3"><CTA href="/employers/hire">Find talent <MoveRight size={18} aria-hidden /></CTA><CTA href="/professionals/join" secondary>Join the network</CTA></div>
        </div>
        <aside className="relative flex min-h-68 flex-col justify-between overflow-hidden rounded-sm bg-[#233f36] p-7 text-white md:min-h-104 md:p-10">
          <div aria-hidden className="absolute inset-0 opacity-15" style={{ backgroundImage: "linear-gradient(90deg, #fff 1px, transparent 1px),linear-gradient(#fff 1px, transparent 1px)", backgroundSize: "52px 52px" }} />
          <div className="relative max-w-sm">
            <p className="text-sm text-[#d0e1d5]">For employers</p>
            <h2 className="mt-4 text-3xl leading-tight font-medium tracking-tight md:text-4xl">Find expertise aligned with your projects.</h2>
          </div>
          <Link className="relative mt-8 flex items-center justify-between gap-3 border-t border-white/30 pt-5 text-sm font-medium" href="/how-it-works">Explore our recruitment approach <ArrowUpRight size={20} aria-hidden /></Link>
        </aside>
      </section>
      <section className="border-y border-[#d8dfd8] bg-white">
        <div className="mx-auto max-w-7xl px-5 py-14 md:px-10 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h2 className="max-w-2xl text-3xl font-semibold tracking-[-0.045em] md:text-5xl">Expertise across the built environment.</h2>
            <Link href="/specialisms" className="flex items-center gap-2 text-sm font-medium underline underline-offset-4">Explore specialisms <ArrowUpRight size={16} aria-hidden /></Link>
          </div>
          <div className="mt-8 grid gap-x-10 sm:grid-cols-2 md:grid-cols-3">
            {specialisms.slice(0, 6).map((s) => <Link className="group flex items-start justify-between gap-5 border-t border-[#d8dfd8] py-5" href={`/specialisms/${s.slug}`} key={s.slug}><div><h3 className="text-lg font-medium">{s.name}</h3><p className="mt-2 text-sm leading-relaxed text-[#566560]">{s.description}</p></div><ArrowUpRight size={18} className="mt-1 shrink-0 transition group-hover:translate-x-1" aria-hidden /></Link>)}
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-9 px-5 py-14 md:grid-cols-2 md:px-10 md:py-20">
        <div><h2 className="text-3xl font-semibold tracking-[-0.045em] md:text-4xl">Hiring with clarity.</h2><p className="mt-4 text-base leading-relaxed text-[#566560]">Start with your requirements, go beyond a CV, and review the right professionals for your role. Candidate privacy and clear evidence are central to our approach.</p><div className="mt-6"><CTA href="/employers">For employers</CTA></div></div>
        <div><h2 className="text-3xl font-semibold tracking-[-0.045em] md:text-4xl">Your next chapter.</h2><p className="mt-4 text-base leading-relaxed text-[#566560]">Explore opportunities relevant to your discipline, software skills and project experience.</p><div className="mt-6"><CTA href="/jobs" secondary>Explore jobs</CTA></div></div>
      </section>
    </>
  );
}
