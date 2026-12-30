import Link from "next/link";
import { PageIntro } from "./public-shell";
import type { IntakeKind } from "@/domains/intake/schemas";

/** No personal fields or CAPTCHA third-party requests while release gate is off. */
export function IntakePreview({ kind }: { kind: IntakeKind }) {
  const employer = kind === "employer",contact=kind==="contact";
  return <PageIntro title={employer ? "Tell us who you need." : contact?"Contact AEC Guild.":"Join the AEC talent network."}>
    <p>{employer ? "Prepare the role, hiring location, required experience and project-specific skills." : contact?"Send inquiries or privacy requests once secure intake is available.":"Prepare your discipline, experience, availability and optional portfolio link."}</p>
    <div role="status" className="mt-8 rounded-md border border-guild-line bg-white p-5 text-base">
      <h2 className="font-semibold text-guild-ink">Registration is not open yet.</h2>
      <p className="mt-2 text-sm leading-relaxed">We are preparing secure submissions. No personal information is collected on this preview.</p>
      <Link className="mt-4 inline-block text-sm font-medium underline" href={employer ? "/employers" : contact?"/":"/professionals"}>Go back</Link>
    </div>
  </PageIntro>;
}
