import Link from "next/link";
import { PageIntro } from "./public-shell";

/** Foundation gate. Do not accept personal data before approved consent and durable backend are ready. */
export function IntakePreview({ kind }: { kind: "employer" | "professional" }) {
  const employer = kind === "employer";
  return <PageIntro title={employer ? "Tell us who you need." : "Join the AEC talent network."}>
    <p>{employer ? "Prepare the role, hiring location, required experience and project-specific skills." : "Prepare your discipline, experience, availability and optional portfolio link."}</p>
    <div role="status" className="mt-8 rounded-md border border-[#cbd8cd] bg-white p-5 text-base">
      <h2 className="font-semibold text-[#192d29]">Registration is not open yet.</h2>
      <p className="mt-2 text-sm leading-relaxed">We are preparing secure submissions. No personal information is collected on this preview.</p>
      <Link className="mt-4 inline-block text-sm font-medium underline" href={employer ? "/employers" : "/professionals"}>Go back</Link>
    </div>
  </PageIntro>;
}
