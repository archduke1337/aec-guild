import Link from "next/link";
export default function NotFound() { return <main className="mx-auto max-w-4xl px-6 py-20"><h1 className="text-4xl font-semibold">Page not found</h1><p className="mt-4 text-guild-muted">The page may have moved or is not available.</p><Link href="/" className="mt-6 inline-block underline">Return home</Link></main>; }
