/** Bound actual bytes; never parse multipart or compressed/encoded request bodies. */
export async function readBoundedJson(request:Request,maxBytes=16384):Promise<{ok:true;value:unknown}|{ok:false;code:"BAD_REQUEST"|"TOO_LARGE"}>{
  const type=request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const encoding=request.headers.get("content-encoding");
  if(type!=="application/json"||!request.body||(encoding&&encoding!=="identity"))return {ok:false,code:"BAD_REQUEST"};
  const length=request.headers.get("content-length");
  if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))return {ok:false,code:"TOO_LARGE"};
  const reader=request.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,text="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>maxBytes){await reader.cancel();return {ok:false,code:"TOO_LARGE"};}
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return {ok:true,value:JSON.parse(text)};
  }catch{return {ok:false,code:"BAD_REQUEST"};}
  finally{reader.releaseLock();}
}
