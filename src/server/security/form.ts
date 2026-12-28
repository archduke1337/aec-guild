/** Bound the actual streamed body size, not only a potentially absent Content-Length. */
export async function readSmallForm(request:Request, maxBytes=4096):Promise<URLSearchParams|null> {
  const type=request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type!=="application/x-www-form-urlencoded" || !request.body) return null;
  const len=request.headers.get("content-length");
  if (len && (!/^\d+$/.test(len) || Number(len)>maxBytes)) return null;
  const reader=request.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let result="", total=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      total+=value.byteLength;
      if (total>maxBytes) { await reader.cancel(); return null; }
      result+=decoder.decode(value,{stream:true});
    }
    result+=decoder.decode();
    return new URLSearchParams(result);
  } catch { return null; } finally { reader.releaseLock(); }
}
