import Link from "next/link";
import { Wordmark } from "@/components/public-shell";
export const metadata = { title: "Staff sign-in", robots: { index: false, follow: false } };
export default function Page() { return <main className="mx-auto max-w-lg px-6 py-16"><Wordmark/><h1 className="mt-12 text-3xl font-semibold tracking-tight">Staff workspace</h1><p className="mt-4 text-[#566560]">Invite-only staff authentication will be activated after the Appwrite environment, membership policies and security tests are ready.</p><Link href="/" className="mt-8 inline-block text-sm underline">Return to website</Link></main>; }
