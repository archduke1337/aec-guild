import {randomUUID} from "node:crypto";
const field="mt-2 w-full rounded-md border border-guild-control bg-white p-3 text-sm";
export function CommercialForm({id,revision,action,agreementRef}:{id:string;revision:number;action:"confirm"|"invoice"|"payment";agreementRef?:string}){
  const confirm=action==="confirm",invoice=action==="invoice";
  return <form method="post" action="/api/v1/staff/commercial" className="space-y-4 rounded-lg border border-guild-line bg-white p-5">
    <h2 className="text-lg font-semibold">{confirm?"Confirm actual placement":invoice?"Record external invoice":"Record reconciled receipt"}</h2>
    <input type="hidden" name="action" value={action}/><input type="hidden" name="id" value={id}/><input type="hidden" name="revision" value={revision}/><input type="hidden" name="op" value={randomUUID()}/>
    {confirm&&<><input type="hidden" name="agreementRef" value={agreementRef}/><p className="text-sm text-guild-muted">Accepted terms reference: {agreementRef}</p><label className="block text-sm font-semibold">Actual joining date<input type="date" name="joiningDate" required className={field}/></label></>}
    <label className="block text-sm font-semibold">{confirm?"Joining evidence reference":invoice?"External invoice reference":"External reconciliation reference"}<input required name="reference" minLength={3} maxLength={120} className={field}/></label>
    <label className="block text-sm font-semibold">{confirm?"Agreed recruitment fee":invoice?"Externally invoiced total due":"Amount actually received"} (INR)<input required name="amount" inputMode="decimal" placeholder="0.00" pattern={"[0-9]{1,8}(\\.[0-9]{1,2})?"} maxLength={11} className={field}/></label>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="attested" value="yes" required className="mt-1 size-5 accent-guild-accent"/><span>{confirm?"I verified actual joining and the fee in the accepted employer agreement.":invoice?"I verified the exact invoice reference and total in the external accounting system.":"I verified the receipt and its allocation to this invoice in the external accounting system."}</span></label>
    <button className="rounded-md bg-guild-primary px-4 py-3 text-sm font-semibold text-white">{confirm?"Confirm placement":invoice?"Record invoice":"Record receipt"}</button>
  </form>;
}
