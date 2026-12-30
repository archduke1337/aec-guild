import Link from "next/link";
import {notFound} from "next/navigation";
import {getCommercialCase} from "@/server/commercial/views";
import {formatRupees} from "@/domains/commercial/contracts";
import {CommercialForm} from "@/components/commercial-form";
export const metadata={title:"Commercial record"};
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{commercial?:string}>}){
  const row=await getCommercialCase((await params).id);if(!row)notFound();const notice=(await searchParams).commercial;
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/commercial">Back to commercial records</Link><h1 className="mt-5 text-3xl font-semibold break-words">{row.organization}</h1><p className="mt-2 text-guild-muted">{row.mandate} · {row.status.replaceAll("_"," ")}</p>
    {notice&&<p role="status" className="mt-4 rounded border border-guild-line bg-white p-3 text-sm">{notice==="saved"||notice==="replayed"?"Review the current record and transaction history below.":"Change was not confirmed or permitted. Review current state before retrying."}</p>}
    {!row.reconciled&&<p role="alert" className="mt-4 rounded border border-guild-warning-line bg-guild-warning-bg p-3 text-sm">Ledger could not be reconciled. Mutations are disabled until an operator reviews the record.</p>}
    <dl className="mt-5 grid gap-4 rounded-lg border border-guild-line bg-white p-5 sm:grid-cols-2">{[["Actual joining",row.joiningDate],["Terms reference",row.agreementRef],["Joining evidence",row.joiningRef],["Agreed fee",formatRupees(row.feePaise)],["Invoice reference",row.invoiceRef??"Not recorded"],["Invoiced total",row.invoicePaise===null?"Not recorded":formatRupees(row.invoicePaise)],["Received",formatRupees(row.paidPaise)],["Outstanding",row.outstandingPaise===null?"Not invoiced":formatRupees(row.outstandingPaise)]].map(([label,value])=><div key={label}><dt className="text-sm text-guild-muted">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>)}</dl>
    <div className="mt-6">{row.canInvoice&&<CommercialForm id={row.id} revision={row.revision} action="invoice"/>}{row.canRecordPayment&&<CommercialForm id={row.id} revision={row.revision} action="payment"/>}</div>
    <h2 className="mt-6 text-xl font-semibold">Recorded events</h2><ul className="mt-3 divide-y rounded-lg border border-guild-line bg-white">{row.events.map(e=><li key={e.id} className="flex flex-wrap justify-between gap-3 p-4"><div><p className="font-semibold capitalize">{e.action}</p><p className="text-sm text-guild-muted break-all">{e.reference}</p><p className="text-xs text-guild-muted">{new Date(e.occurredAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</p></div><span className="font-semibold">{formatRupees(e.amountPaise)}</span></li>)}</ul>
    <p className="mt-4 text-sm text-guild-muted">This register is not an invoice generator or bank integration; use approved external accounting records for corrections and reconciliation.</p>
  </section>;
}
