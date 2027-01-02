export type DashboardItem={id:string;label:string;status:string;href:string};
export type DashboardSource=()=>Promise<DashboardItem[]|null>;
/** Bounded previews, never whole-database counts. Disabled sources are not queried. */
export async function collectDashboard(modules:{path:string;ready:boolean}[],sources:Record<string,DashboardSource>):Promise<Record<string,{state:"ready"|"unavailable";items:DashboardItem[]}>>{
  return Object.fromEntries(await Promise.all(modules.filter(m=>m.ready&&sources[m.path]).map(async m=>{
    try{const rows=await sources[m.path]();return [m.path,rows===null?{state:"unavailable" as const,items:[]}:{state:"ready" as const,items:rows.slice(0,5)}];}
    catch{return [m.path,{state:"unavailable" as const,items:[]}];}
  })));
}
