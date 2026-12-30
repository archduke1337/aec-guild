import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageIntro } from "@/components/public-shell";
import { specialisms } from "@/config/specialisms";
export const metadata = { title: "Specialisms" };
export default function Page() { return <><PageIntro title="Specialist talent, by discipline."><p>Explore the technical and project expertise we plan to support across the built environment.</p></PageIntro><section className="mx-auto grid max-w-7xl gap-6 px-5 pb-20 sm:grid-cols-2 md:px-10">{specialisms.map(s=><Link href={`/specialisms/${s.slug}`} key={s.slug} className="flex justify-between gap-4 border-t border-guild-line py-5"><div><h2 className="text-xl font-medium">{s.name}</h2><p className="mt-2 text-guild-muted">{s.description}</p></div><ArrowUpRight size={20} aria-hidden /></Link>)}</section></>; }
