export default function Loading(){
 return <section aria-busy="true" aria-label="Loading workspace"><p role="status" className="text-sm text-guild-muted">Loading your workspace…</p><div aria-hidden="true" className="mt-6 grid gap-4 sm:grid-cols-2">{[0,1,2,3].map(i=><div key={i} className="h-40 rounded-md border border-guild-line bg-white"/>)}</div></section>;
}
