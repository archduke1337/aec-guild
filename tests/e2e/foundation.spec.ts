import { expect, test } from "@playwright/test";

test("public navigation leads to gated intake without collecting PII", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Building teams that build the world." })).toBeVisible();
  await page.getByRole("link", { name: "Find talent" }).click();
  await expect(page.getByRole("heading", { name: "Registration is not open yet." })).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
  await page.goto("/jobs");
  await expect(page.getByText("There are no published vacancies on this preview.", { exact: false })).toBeVisible();
});
test("manifest and offline fallback are reachable, preview stays noindex", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBeTruthy();
  expect((await manifest.json()).display).toBe("standalone");
  expect((await request.get("/offline.html")).ok()).toBeTruthy();
  const health = await request.get("/api/health");
  expect(await health.json()).toEqual({ status: "ok", slice: "account-portals", integrationReady: false });
  const auth = await request.get("/workspace/login");
  expect(auth.headers()["x-robots-tag"]).toContain("noindex");
  expect(auth.headers()["cache-control"]).toContain("no-store");
});

test("PWA caches only the offline shell", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.goto("/workspace/login");
  await page.goto("/");
  const urls = await page.evaluate(async () => {
    const keys = await caches.keys();
    const guildKeys = keys.filter(key => key.startsWith("aec-guild-shell-"));
    return Promise.all(guildKeys.map(async key => (await (await caches.open(key)).keys()).map(request => new URL(request.url).pathname)));
  });
  expect(urls.flat()).toEqual(["/offline.html"]);
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
});

test("protected workspace and all auth endpoints fail closed without environment",async({page,request})=>{
  await page.goto("/workspace");
  await expect(page).toHaveURL(/\/workspace\/login/);
  await expect(page.getByText("Staff sign-in is currently unavailable.",{exact:false})).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
  for(const endpoint of ["login","logout","mfa","recovery"]){
    const response=await request.post("/api/v1/auth/"+endpoint,{form:{email:"test@example.invalid",password:"synthetic"}});
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  await page.goto("/workspace/leads/unknown");
  await expect(page.getByText("Synthetic Company",{exact:false})).toHaveCount(0);
});

test("all three public submissions stay closed by default and staff review is protected",async({page,request})=>{
  for(const [path,kind] of [["/employers/hire","employer"],["/professionals/join","professional"],["/contact","contact"]]){
    await page.goto(path);
    await expect(page.locator("form")).toHaveCount(0);
    const response=await request.post("/api/v1/intake/"+kind,{data:{payload:{}}});
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  for(const path of ["/workspace/privacy","/workspace/professionals"]){
    await page.goto(path);
    await expect(page).toHaveURL(/\/workspace\/login/);
  }
});

test("recruitment workspace and mutation endpoints default closed",async({page,request})=>{
  for(const path of ["/workspace/requirements","/workspace/organizations/unknown","/workspace/recruitment","/workspace/recruitment/unknown","/workspace/follow-ups"]){
    await page.goto(path);
    await expect(page).toHaveURL(/\/workspace\/login/);
  }
  const res=await request.post("/api/v1/staff/recruitment",{data:{action:"convert_lead",id:"synthetic"}});
  expect(res.status()).toBe(503);
  expect(res.headers()["cache-control"]).toContain("no-store");
});

test("Phase 4 default closed, unknown jobs and private endpoints do not collect information",async({page,request})=>{
  const detail=await page.goto("/jobs/unknown-job");expect(detail?.status()).toBe(404);
  const apply=await request.post("/api/v1/jobs/unknown-job/apply",{data:{payload:{}}});expect(apply.status()).toBe(503);expect(apply.headers()["cache-control"]).toContain("no-store");
  const staff=await request.post("/api/v1/staff/jobs",{data:{}});expect(staff.status()).toBe(503);
  await page.goto("/workspace/jobs");await expect(page).toHaveURL(/workspace\/login/);
});

test("Phase 5 verification, private evidence and notifications default closed",async({page,request})=>{
  for(const path of ["/workspace/verification","/workspace/notifications"]){await page.goto(path);await expect(page).toHaveURL(/workspace\/login/);}
  for(const path of ["/api/v1/staff/verification","/api/v1/staff/notifications","/api/v1/staff/verification/unknown/evidence"]){
    const result=await request.post(path,{data:{}});expect(result.status()).toBe(503);expect(result.headers()["cache-control"]).toContain("no-store");
  }
  expect((await request.get("/api/v1/staff/verification/unknown/evidence")).status()).toBe(404);
});

test("restricts active content and form destinations, without breaking hydration",async({page,request})=>{
  const res=await request.get("/");
  const csp=res.headers()["content-security-policy"];
  for(const directive of ["default-src 'self'","form-action 'self'","base-uri 'none'","object-src 'none'","frame-ancestors 'none'","worker-src 'self'"])expect(csp).toContain(directive);
  expect(csp).not.toContain("'unsafe-eval'");
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Building teams that build the world."})).toBeVisible();
  const login=await request.get("/workspace/login");
  expect(login.headers()["cache-control"]).toContain("no-store");
});


test("role chooser links every account type and private portal writes fail closed",async({page,request})=>{
  await page.goto("/portal");
  await expect(page.getByRole("heading",{name:"Choose your account"})).toBeVisible();
  for(const href of ["/portal/candidate/login","/portal/employer/login","/workspace/login","/portal/candidate/register","/portal/employer/register"]){
    await expect(page.locator(`a[href="${href}"]`)).toBeVisible();
  }
  for(const path of ["/portal/candidate","/portal/employer","/portal/candidate/intake"]){
    await page.goto(path);await expect(page).toHaveURL(/\/portal\/(candidate|employer)\/login/);
  }
  for(const path of ["/api/v1/portal/candidate/intake","/api/v1/portal/employer/intake","/api/v1/portal/candidate/apply/unknown","/api/v1/staff/status"]){
    const res=await request.post(path,{data:{}});expect(res.status()).toBe(503);expect(res.headers()["cache-control"]).toContain("no-store");
  }
  await page.goto("/workspace/system");await expect(page).toHaveURL(/\/workspace\/login/);
});

// Also usable in CI executors without a Chromium binary. This is a real HTTP
// test of Next's built application, not a substitute for interactive E2E.
test("account portal HTTP release gates",async({request})=>{
  const chooser=await request.get("/portal");expect(chooser.status()).toBe(200);
  for(const href of ["/portal/candidate/login","/portal/employer/login","/workspace/login","/portal/candidate/register","/portal/employer/register"]){
    expect(await chooser.text()).toContain(`href="${href}"`);
  }
  for(const [path,location] of [["/portal/candidate","/portal/candidate/login"],["/portal/employer","/portal/employer/login"],["/portal/candidate/intake","/portal/candidate/login"],["/workspace/system","/workspace/login"]]){
    const res=await request.get(path,{maxRedirects:0});expect(res.status()).toBe(307);expect(res.headers().location).toContain(location);
  }
  for(const path of ["/api/v1/portal/candidate/intake","/api/v1/portal/employer/intake","/api/v1/portal/candidate/apply/unknown","/api/v1/staff/status"]){
    const res=await request.post(path,{data:{}});expect(res.status()).toBe(503);expect(res.headers()["cache-control"]).toContain("no-store");
  }
  expect((await request.post("/api/v1/portal/employer/apply/unknown",{data:{}})).status()).toBe(404);
});

test("account governance HTTP release gates",async({request})=>{
  for(const [path,location] of [["/portal/candidate/privacy","/portal/candidate/login"],["/portal/employer/privacy","/portal/employer/login"],["/portal/employer/organizations","/portal/employer/login"],["/workspace/organizations/unknown/access","/workspace/login"]]){
    const res=await request.get(path,{maxRedirects:0});expect(res.status()).toBe(307);expect(res.headers().location).toContain(location);
  }
  expect((await request.get("/portal/candidate/organizations")).status()).toBe(404);
  for(const path of ["/api/v1/portal/candidate/privacy","/api/v1/portal/employer/privacy","/api/v1/staff/organization-access","/api/v1/staff/lifecycle"]){
    const res=await request.post(path,{data:{}});expect(res.status()).toBe(503);expect(res.headers()["cache-control"]).toContain("no-store");
  }
  expect((await request.post("/api/v1/portal/unknown/privacy",{data:{}})).status()).toBe(404);
});

test("brand and commercial HTTP release gates",async({request})=>{
  const home=await request.get("/"),html=await home.text();
  expect(home.status()).toBe(200);
  expect(html).toContain("brand%2Flogo.webp");
  expect(html).toContain("brand%2Fmark.webp");
  expect(html).toContain('name="theme-color" content="#633742"');
  expect(html).toContain("/icons/apple-touch-icon.png");
  const manifest=await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.theme_color).toBe("#633742");expect(manifest.background_color).toBe("#fcf7f3");
  expect(manifest.icons).toEqual(expect.arrayContaining([expect.objectContaining({src:"/icons/maskable-512.png",purpose:"maskable"})]));
  for(const [path,type] of [["/brand/logo.webp","image/webp"],["/brand/mark.webp","image/webp"],["/icons/icon-192.png","image/png"],["/icons/icon-512.png","image/png"],["/icons/maskable-512.png","image/png"],["/icons/apple-touch-icon.png","image/png"],["/favicon.ico","image/"]]){
    const response=await request.get(path);expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain(type);
    expect((await response.body()).byteLength).toBeLessThan(40000);
  }
  expect((await (await request.get("/offline.html")).text())).toContain("#633742");
  for(const path of ["/workspace/commercial","/workspace/commercial/unknown"]){
    const res=await request.get(path,{maxRedirects:0});expect(res.status()).toBe(307);expect(res.headers().location).toContain("/workspace/login");
  }
  for(const path of ["/api/v1/staff/commercial","/api/v1/staff/inquiry"]){
    const res=await request.post(path,{data:{}});expect(res.status()).toBe(503);expect(res.headers()["cache-control"]).toContain("no-store");
  }
});

test("password-only staff provisioning HTTP gates",async({request})=>{
 const page=await request.get("/workspace/activate",{maxRedirects:0});
 expect(page.status()).toBe(307);expect(page.headers().location).toContain("/workspace/login");
 for(const path of ["/api/v1/staff/create","/api/v1/staff/invite","/api/v1/auth/activate"]){
   const r=await request.post(path,{data:{}});expect(r.status()).toBe(503);expect(r.headers()["cache-control"]).toContain("no-store");
 }
});

test("account export HTTP authorization",async({request})=>{
  for(const kind of ["candidate","employer"]){
    const r=await request.get(`/api/v1/portal/${kind}/export`);
    expect(r.status()).toBe(401);expect(r.headers()["cache-control"]).toContain("no-store");
    expect(await r.json()).toEqual({ok:false});
  }
  expect((await request.get("/api/v1/portal/owner/export")).status()).toBe(404);
});
