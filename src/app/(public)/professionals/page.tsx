import { CTA, PageIntro } from "@/components/public-shell";
export const metadata = { title: "For professionals" };
export default function Page() { return <><PageIntro title="Your career is more than a CV."><p>Build a career around your AEC discipline, technical skills and project expertise. Registration is intended to be free; candidate profiles remain private by default.</p><div className="mt-8 flex flex-wrap gap-3"><CTA href="/professionals/join">Join the talent network</CTA><CTA href="/jobs" secondary>Explore jobs</CTA></div></PageIntro></>; }
