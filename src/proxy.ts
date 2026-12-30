import {NextRequest,NextResponse} from "next/server";
import {canonicalPageUrl} from "@/config/canonical-origin";
export function proxy(request:NextRequest){
  const url=canonicalPageUrl(process.env,request.headers.get("host"),request.nextUrl.pathname,request.nextUrl.search,request.method);
  return url?NextResponse.redirect(url,{status:307,headers:{"Cache-Control":"private, no-store"}}):NextResponse.next();
}
export const config={matcher:["/workspace/:path*","/portal/:path*","/admin","/employers/hire","/professionals/join","/contact","/jobs/:path*"]};
