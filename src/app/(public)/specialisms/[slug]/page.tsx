import { notFound } from "next/navigation";
import { CTA, PageIntro } from "@/components/public-shell";
import { specialisms } from "@/config/specialisms";
export function generateStaticParams() { return specialisms.map(({slug})=>({slug})); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const {slug}=await params; return {title: specialisms.find(s=>s.slug===slug)?.name ?? "Specialism"}; }
export default async function Page({params}:{params:Promise<{slug:string}>}) { const {slug}=await params; const s=specialisms.find(item=>item.slug===slug); if(!s) notFound(); return <PageIntro title={s.name}><p>{s.description}</p><h2 className="mt-8 text-xl font-semibold text-[#192d29]">Areas of expertise</h2><ul className="mt-3 list-inside list-disc space-y-1 text-base">{s.skills.map(skill=><li key={skill}>{skill}</li>)}</ul><div className="mt-8 flex flex-wrap gap-3"><CTA href="/employers/hire">Hire talent</CTA><CTA href="/professionals/join" secondary>Join the network</CTA></div></PageIntro>; }
