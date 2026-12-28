import { CTA, PageIntro } from "@/components/public-shell";
export const metadata = { title: "Jobs" };
export default function Page() { return <PageIntro title="Your next opportunity."><p>There are no published vacancies on this preview. We will list actual approved openings when the recruitment backend is configured.</p><div className="mt-8"><CTA href="/professionals">Explore professional services</CTA></div></PageIntro>; }
