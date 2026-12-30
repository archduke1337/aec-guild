import { getIntakeConfig } from "@/config/intake-env";
import type { IntakeKind } from "@/domains/intake/schemas";
import { IntakeForm } from "./intake-form";
import { IntakePreview } from "./intake-preview";

const copy:Record<IntakeKind,{title:string;description:string;aside:string}>={
  employer:{title:"Tell us who you need.",description:"Share your hiring requirement and the best way to reach you.",aside:"We review requirements before contacting employers. A submission is not an agreement or placement commitment."},
  professional:{title:"Join the AEC talent network.",description:"Tell us about your expertise and availability.",aside:"No account or CV upload is required. We review each registration separately; your profile is not made public or automatically shared."},
  contact:{title:"Contact AEC Guild.",description:"Send an inquiry, correction or consent withdrawal request.",aside:"Privacy requests are reviewed by authorized staff. Identity verification is required before changes are made."},
};
export function IntakePage({kind}:{kind:IntakeKind}){
  const config=getIntakeConfig(process.env);
  if(!config)return <IntakePreview kind={kind}/>;
  const content=copy[kind];
  return <section className="mx-auto max-w-7xl px-5 py-12 md:px-10 md:py-16">
    <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.045em] md:text-6xl">{content.title}</h1>
    <p className="mt-4 max-w-2xl text-lg text-guild-muted">{content.description}</p>
    <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-10">
      <IntakeForm kind={kind} policyVersion={config.AEC_CONSENT_POLICY_VERSION} policyUrl={config.AEC_CONSENT_POLICY_URL} siteKey={config.TURNSTILE_SITE_KEY}/>
      <aside className="border-t border-guild-control pt-5 text-sm leading-relaxed text-guild-muted"><h2 className="mb-2 font-semibold text-guild-ink">What happens next</h2>{content.aside}</aside>
    </div>
  </section>;
}
