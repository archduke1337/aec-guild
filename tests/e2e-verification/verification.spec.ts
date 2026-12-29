import {expect,test} from "@playwright/test";
test("assigned verifier sees review and quarantine upload, other verifier denied",async({page,context})=>{
  const login=(role:string)=>context.addCookies([{name:"aec_staff_dev",value:"synthetic-"+role+"-session",url:"http://127.0.0.1:3002",httpOnly:true,sameSite:"Strict"}]);
  await login("verifier");await page.goto("/workspace/verification");
  await expect(page.getByRole("heading",{name:"Verification checks"})).toBeVisible();
  await page.goto("/workspace/verification/reviewing-check");
  await expect(page.getByRole("heading",{name:"education check",exact:false})).toBeVisible();
  await expect(page.getByRole("button",{name:"Record outcome"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Revoke outcome / cancel check"})).toHaveCount(0);
  await page.route("**/api/v1/staff/verification/reviewing-check/evidence",async route=>{
    expect(route.request().headers()["content-type"]).toBe("application/pdf");
    expect(route.request().postDataBuffer()?.toString()).toContain("%PDF-1.7");
    await route.fulfill({status:200,json:{ok:true,code:"SAVED"}});
  });
  await page.getByLabel("PDF evidence (maximum 3 MB)").setInputFiles({name:"synthetic.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7\nSynthetic preflight\n%%EOF\n")});
  await page.getByRole("button",{name:"Upload to quarantine"}).click();
  await expect(page.getByRole("status")).toContainText("scanner approval");
  await page.goto("/workspace/verification/quarantined-check");
  await expect(page.getByText("File: quarantined",{exact:false})).toBeVisible();
  await expect(page.getByRole("link",{name:"Download approved PDF"})).toHaveCount(0);
  await login("other-verifier");const denied=await page.goto("/workspace/verification/reviewing-check");expect(denied?.status()).toBe(404);
});
test("manager can assign checks and monitor retry but not access evidence; recruiter denied",async({page,context})=>{
  const login=(role:string)=>context.addCookies([{name:"aec_staff_dev",value:"synthetic-"+role+"-session",url:"http://127.0.0.1:3002",httpOnly:true,sameSite:"Strict"}]);
  await login("manager");await page.goto("/workspace/professionals/candidate");
  await expect(page.getByRole("button",{name:"Assign verification check"})).toBeVisible();
  await page.goto("/workspace/verification/quarantined-check");
  await expect(page.getByRole("button",{name:"Record verified consent withdrawal"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Record outcome"})).toHaveCount(0);
  await expect(page.getByText("File: quarantined",{exact:false})).toHaveCount(0);
  const res=await page.request.get("/api/v1/staff/verification/quarantined-check/evidence");expect(res.status()).toBe(404);
  await page.goto("/workspace/notifications");
  await expect(page.getByRole("button",{name:"Make eligible for next worker run"})).toBeVisible();
  await page.route("**/api/v1/staff/notifications",async route=>{
    const c=route.request().postDataJSON();expect(c).toMatchObject({action:"retry_intake_notification",revision:1});expect(c).not.toHaveProperty("recipientRef");
    await route.fulfill({status:200,json:{ok:true,code:"SAVED"}});
  });
  await page.getByRole("button",{name:"Make eligible for next worker run"}).click();
  await expect(page.getByRole("status")).toContainText("Change saved and confirmed");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await login("recruiter");expect((await page.goto("/workspace/verification/quarantined-check"))?.status()).toBe(404);
  expect((await page.goto("/workspace/notifications"))?.status()).toBe(404);
});
