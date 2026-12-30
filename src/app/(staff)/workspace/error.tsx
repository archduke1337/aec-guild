"use client";
export default function WorkspaceError({reset}:{error:Error;reset:()=>void}){
  return <section role="alert" className="rounded-md border border-guild-line bg-white p-6"><h1 className="text-xl font-semibold">Workspace temporarily unavailable</h1><p className="mt-2 text-sm">No records are shown. Try again or contact your administrator.</p><button type="button" onClick={()=>reset()} className="mt-4 rounded-md border border-guild-control px-4 py-2 text-sm">Try again</button></section>;
}
