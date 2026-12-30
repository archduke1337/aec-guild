/** Only canonicalize safe page navigation on production, never POST/API,
 * preview, development, or an untrusted forwarded origin. */
export function canonicalPageUrl(env:Record<string,string|undefined>,host:string|null,path:string,search:string,method:string){
  if(env.VERCEL_ENV!=="production"||!env.APP_BASE_URL||!host||!["GET","HEAD"].includes(method))return null;
  if(path.startsWith("/api/")||path.startsWith("/_next/"))return null;
  let target:URL;try{target=new URL(env.APP_BASE_URL);}catch{return null;}
  if(target.protocol!=="https:"||target.username||target.password||target.pathname!=="/"||target.search||target.hash||host.toLowerCase()===target.host.toLowerCase())return null;
  target.pathname=path;target.search=search;return target;
}
